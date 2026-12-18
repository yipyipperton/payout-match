# Payout Match

Compare a payout CSV against outbound **native USDC on Base**. The workspace shows exact matches, ambiguous matches and rows not found in the evidence, then exports a report. The sample is fictional and makes no blockchain requests.

## Run it

```sh
python3 -m http.server 8080 --directory site
# http://localhost:8080
node --test
```

- **Expected:** `reference,recipient,amount` (up to 500 rows). Use a complete public sender wallet.
- **Scan Base:** choose one to three completed UTC dates within the past seven days. The browser reads finalized Base logs from the public PublicNode RPC and filters to Circle's native Base USDC contract and sender. No CSV contents are uploaded. An unavailable provider or incomplete range fails the whole run.
- **Import CSV:** `tx_hash,log_index,sender,recipient,amount`. Export native Base USDC only and filter to the intended dates before importing. Imported data is not verified against the chain. The app handles at most 10,000 transfer records.
- **Match rule:** exact wallet and six-decimal amount within the selected evidence, with a one-to-one match. Equal payout rows, multiple candidate logs and conflicting evidence are never silently matched. “Not found” is not authorization to pay again. References are exported safely for spreadsheets.

This tool does not connect a wallet, hold funds, send payments, handle fiat conversions, or attest that an invoice was paid.

## Deploy to GitHub Pages

Set **Settings → Pages → Source → GitHub Actions** in the repository. The included workflow tests the app and deploys the static `site/` directory. All asset references are relative, so it also runs under a GitHub Pages project subpath.
