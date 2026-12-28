# Foodo Merchant: store listing

Copy each block into App Store Connect or Play Console.

## Both stores

| | |
|---|---|
| App name | Foodo Merchant |
| Privacy policy | https://dashboard.foodo.ng/privacy |
| Support | https://dashboard.foodo.ng/support |
| Marketing site | https://www.foodo.ng |
| Account deletion | https://dashboard.foodo.ng/delete-account |
| Contact email | support@foodo.ng |
| Price | Free, no in-app purchases |
| Bundle ID / package | com.foodo.merchant |

## Apple

**Subtitle** (30 max)

```
Orders, menu and payouts
```

**Promotional text** (170 max)

```
Your restaurant's orders, menu and money in one app. Hear every new order, mark dishes sold out in a tap, and see what you're owed.
```

**Keywords** (100 max)

```
restaurant,orders,kitchen,food,delivery,menu,payout,sales,takeaway,vendor,nigeria,naira,customers
```

**Category**: Business. **Secondary**: Food & Drink.

**Version notes**: not needed for the first release.

## Google

**Short description** (80 max)

```
Run your restaurant from your phone: orders, menu, customers and payouts.
```

**Category**: Business.

## Full description (both, 4000 max)

```
Foodo Merchant is for restaurants that sell on Foodo. Take orders, run your menu and keep track of your money from your phone.

ORDERS
Hear a sound for every new order. Accept it, say how long it will take, and move it along until it reaches your customer. Pre-orders wait until it's time.

KITCHEN DISPLAY
Turn a tablet on its side and see every order at once. The screen stays on during service.

MENU
Change a price or mark a dish sold out in seconds. Your customers see it straight away.

PAYOUTS
See what you're owed, which orders it came from and what has been paid to you.

ANALYTICS
Know your best sellers, your busiest hours and which customers came back.

CUSTOMERS
See your regulars, spot who hasn't ordered in a while, and message them on WhatsApp.

OFFERS AND LOYALTY
Create promo codes and discounts, and reward customers who keep ordering.

STAFF
Give your kitchen its own sign-in that shows only orders and the menu.

You need a Foodo restaurant account to sign in. To get one, visit foodo.ng.
```

## Screenshots to take

On a real phone and tablet, signed in to the demo restaurant, light mode.
Never use a real restaurant's customers or phone numbers.

1. Orders with two or three new orders
2. Home
3. Analytics
4. Wallet
5. Menu
6. Customers
7. Kitchen display on a tablet, landscape

Apple needs at least one iPhone set and one 13-inch iPad set (2064 x 2752 or
2752 x 2064), because the app supports iPad. Google needs at least two phone screenshots.
`assets/play-icon-512.png` and `assets/play-feature-1024x500.png` are ready for Google.

## Notes for Apple's reviewer

```
Foodo Merchant is a tool for restaurants that sell food through Foodo in Nigeria. Any restaurant can apply for an account at foodo.ng. Accounts are created after we set the restaurant up, so there is no sign-up in the app.

Demo owner account: [ADD EMAIL AND PASSWORD IN APP STORE CONNECT, NOT HERE]

What to try:
1. Orders: open a new order and tap Accept.
2. Menu: More > Menu, then turn a dish off.
3. Account deletion: More > Account & help > Delete account.

The app sells nothing. Payments are made by diners on the web for food prepared by the restaurant, so in-app purchase does not apply. Notifications are used only for order alerts. Photos are used only when the owner picks a picture for a dish or the store.
```

## Privacy answers

Based on what the app's code sends. Recheck if Sentry or PostHog is left out of the build.
Tracking: **No**. Ads: **No**. Data sold: **No**. Encrypted in transit: **Yes**.
Users can ask for deletion: **Yes**. All of it is linked to the user.

| Apple data type | Why it is collected |
|---|---|
| Name (staff name; customer name on a payment link) | App functionality |
| Email address | App functionality, analytics |
| Phone number (the restaurant's contact numbers) | App functionality |
| Physical address (the restaurant's) | App functionality |
| Photos (only ones picked) | App functionality |
| Other user content (menu text, offers, messages) | App functionality |
| User ID | App functionality, analytics |
| Device ID (push token) | App functionality |
| Product interaction (PostHog) | Analytics |
| Crash and performance data (Sentry) | App functionality |

For Google's Data safety form, "Shared" is **No** for all of these if Supabase, Sentry,
PostHog and Expo act only as our service providers.

## Age rating

Answer No to violence, sexual content, gambling, drugs and user-to-user chat.
Google target age: 18 and over (a business tool).
