const { app } = require('@azure/functions');
const { TableClient, AzureNamedKeyCredential } = require('@azure/data-tables');

// ─────────────────────────────────────────────────────────────
//  CONFIG
// ─────────────────────────────────────────────────────────────
// In production, this matches the app setting we set in deploy.sh
const CONN_STR = process.env.BINGO_STORAGE_CONNECTION_STRING;
const TABLE_NAME = 'BingoState';

let tableClient;

function getClient() {
  if (tableClient) return tableClient;
  if (!CONN_STR) throw new Error("Missing BINGO_STORAGE_CONNECTION_STRING");
  
  // Create client from connection string
  tableClient = TableClient.fromConnectionString(CONN_STR, TABLE_NAME);
  return tableClient;
}

// Helper to ensure table exists (lazy init)
let tableChecked = false;
async function ensureTable() {
  if (tableChecked) return;
  try {
    const client = getClient();
    await client.createTable();
    tableChecked = true;
  } catch (err) {
    if (err.statusCode !== 409) { // 409 = Table already exists
      console.error("Table creation error:", err);
    } else {
      tableChecked = true;
    }
  }
}

// ─────────────────────────────────────────────────────────────
//  FUNCTION: Sync Game State
// ─────────────────────────────────────────────────────────────
app.http('gameState', {
  methods: ['GET', 'POST'],
  authLevel: 'anonymous',
  handler: async (request, context) => {
    try {
      await ensureTable();
      const client = getClient();
      
      let gameId = request.query.get('id');
      let body = null;

      if (request.method === 'POST') {
        try {
           body = await request.json();
           if (!gameId && body && body.id) gameId = body.id;
        } catch (e) {
           return { status: 400, body: "Invalid JSON body" };
        }
      }

      if (!gameId) {
        return { status: 400, body: "Missing 'id' parameter" };
      }
     
      // Sanitize ID for PartitionKey
      const pKey = "game";
      const rKey = gameId.replace(/[^a-zA-Z0-9-]/g, '');

      if (request.method === 'GET') {
        try {
          const entity = await client.getEntity(pKey, rKey);
          return {
            status: 200,
            jsonBody: JSON.parse(entity.data)
          };
        } catch (err) {
          if (err.statusCode === 404) {
             // Return default/empty state if allowed, or just 404
             return { status: 404, body: "Game not found" };
          }
          throw err;
        }
      } 
      
      else if (request.method === 'POST') {
        // body is already parsed above
        const entity = {
          partitionKey: pKey,
          rowKey: rKey,
          data: JSON.stringify(body)
        };
        
        await client.upsertEntity(entity, "Replace");
        return { status: 200, body: "Saved" };
      }

    } catch (error) {
      context.error(error);
      return { status: 500, body: error.message };
    }
  }
});
