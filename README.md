# Onaira sales analytics

Upload the sale report from the billing software and analyse sales party by party.

## Start

```bash
npm install
npm run build
npm start
```

Open http://localhost:4000. The first time, create the owner account, then upload the report (.xlsx).

While changing the code, use `npm run dev` and open http://localhost:5173.

## Good to know

- Data is saved in `data/onaira.db`. Copy the `data` folder to keep a backup. To use MongoDB instead, see below.
- Forgot the password: `npm run reset-password -- admin` (your username) on this computer.
- The login can come from settings instead: fill in `ADMIN_USERNAME` and `ADMIN_PASSWORD` in `.env` (or in the hosting service's environment variables) and restart. They replace the saved login.
- Tests: `npm test`.
- The website is only open on this computer. To put it online, run it behind HTTPS and set `HOST=0.0.0.0` and `SECURE_COOKIES=true`.
- `BUSINESS_NAME` sets the name printed on PDF reports.

## Use MongoDB

1. Open `.env` (copy `.env.example` if it is missing). Paste the connection string from Atlas (Connect, then Drivers) and type the database password.
2. In Atlas, open Network Access and allow this computer's IP address.
3. Start the website again. It prints where data is saved.

MongoDB starts empty: create the account and upload the report again. `MONGODB_DB` changes the database name (`onaira`).

## How numbers are worked out

- **Sales** use the bill amount, once per bill, including tax. Items and prices use quantity × rate, before tax.
- **Party**: same name with the same GST number or the same place. The same name with neither in common is a different shop, shown with its place.
- **Shops in Remarks**: when Remarks names a shop, the bill counts under that shop, not the party it was made out to. Notes such as "by hand" are ignored.
- **To confirm**: names and places that look alike are listed there. The owner's answers are saved and can be changed.
- **Status**: days from the last bill to the newest bill in the data. Active up to 30, Slowing 31 to 45, Quiet over 45.
- **Order**: bills on the same day or back-to-back days are one order.
- **Usual gap**: middle value of the earlier gaps between orders, leaving out the latest. Needs at least 4 orders.
- **Similar parties**: the 19 parties closest in sales.
