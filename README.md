# BrainPay

## Apps Script setup

1. Open the Google Apps Script project linked to the BrainPay spreadsheet.
2. In **Project Settings → Script properties**, add `CREATOR_PASS` and set its value to a strong, unique creator password. Do not put the value in source files or commit it.
3. Save the property, then run `setup` once from the Apps Script editor. Setup stops with an error if `CREATOR_PASS` is missing and creates the creator account only if it does not already exist.
4. Deploy the project as a web app (**Execute as: Me**). Set **Who has access** to the audience required by your deployment.
5. If the deployment URL differs from the one configured in the frontend, update `GAS_URL` in `script.js` and `admin/script.js`.

The creator password is stored in Apps Script Script Properties, not in this repository.
