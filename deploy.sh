#!/usr/bin/env bash
# ─────────────────────────────────────────────────────────
#  Quick deploy: Super Bowl LX Bingo
#  Choose ONE of the two options below.
# ─────────────────────────────────────────────────────────
set -euo pipefail

RG="sb-bingo-rg"
LOCATION="eastus2"

echo "──────────────────────────────────────"
echo " Super Bowl LX Bingo – Azure Deploy"
echo "──────────────────────────────────────"

if ! command -v swa &> /dev/null; then
    echo "❌ Error: Azure Static Web Apps CLI (swa) is not installed."
    echo "   Install it with: npm install -g @azure/static-web-apps-cli"
    exit 1
fi

echo "▶ Login to Azure…"
az login -o none
echo "✅ Logged in"

# 1. Create Resource Group
echo "▶ Creating resource group '$RG'…"
az group create --name "$RG" --location "$LOCATION" -o none

# 2. Create Storage Account (for Table Storage)
ACCOUNT="sbbingo$(openssl rand -hex 3)"
echo "▶ Creating storage account '$ACCOUNT'…"
az storage account create \
  --name "$ACCOUNT" \
  --resource-group "$RG" \
  --location "$LOCATION" \
  --sku Standard_LRS \
  --kind StorageV2 \
  -o none

# Get connection string
CONN_STR=$(az storage account show-connection-string \
  --name "$ACCOUNT" \
  --resource-group "$RG" \
  --query connectionString \
  -o tsv)

echo "✅ Storage ready"

# 3. Create & Deploy Static Web App
APP_NAME="sb-bingo-app"
echo "▶ Ensuring Static Web App resource exists (Standard SKU)…"
az staticwebapp create \
  --name "$APP_NAME" \
  --resource-group "$RG" \
  --location "$LOCATION" \
  --sku Standard \
  -o none || echo "   (Resource already exists or updated)"

echo "▶ Deploying code via SWA CLI…"
swa deploy \
  --app-name "$APP_NAME" \
  --resource-group "$RG" \
  --env production \
  --app-location "src" \
  --api-location "api" \
  --output-location "." \
  --api-language node \
  --api-version 20 \
  --no-use-keychain

# 4. Set App Settings (Connection String)
echo "▶ Configuring backend connection…"
az staticwebapp appsettings set \
  --name "$APP_NAME" \
  --resource-group "$RG" \
  --setting-names "BINGO_STORAGE_CONNECTION_STRING=$CONN_STR" \
  -o none

URL=$(az staticwebapp show --name "$APP_NAME" --resource-group "$RG" --query defaultHostname -o tsv)

echo ""
echo "🎉 SUCCESS! Your Bingo App is live with Real-Time Sync:"
echo "👉 https://$URL"
echo ""

