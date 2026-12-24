# Telegram and email setup: your steps

Login codes go on Telegram and by email. Everything else (reminders, receipts, lesson updates) goes by email. WhatsApp is switched off.

The code, the database and the **FirstGear: Message delivery** workflow in n8n (unpublished) are done. These steps need your accounts and passwords, so only you can do them. Enter tokens and passwords in n8n, never in chat.

## 1. Telegram Gateway

1. Open <https://gateway.telegram.org> and log in with your own phone number.
2. In the account settings, copy the **API token**.
3. Test first: codes to your own number are free.
4. Before going live, add credit with **Add Funds on Fragment**. Each delivered code costs about $0.01.

Spending is capped at 50 Telegram codes in 24 hours for the whole school (about $0.50), and 3 per person who also has an email. Past that, codes go by email only. Change it with `TELEGRAM_CODES_PER_DAY` in `.env`; `0` switches Telegram off.

## 2. Email sender

- **To test:** use a Gmail address. Turn on 2-Step Verification at <https://myaccount.google.com/security>, then create an app password at <https://myaccount.google.com/apppasswords>.
- **To go live:** use an address on the school's own domain, for example with Google Workspace. Use a mailbox someone reads, because people may reply.

## 3. n8n

Open <http://localhost:5678>, then **FirstGear: Message delivery**.

**Send on Telegram** node: under **Bearer Auth**, create a credential and paste the API token.

**Send email** node:

1. Create an **SMTP** credential:

   | Field | Gmail or Google Workspace value |
   | :--- | :--- |
   | User | the full email address |
   | Password | the app password |
   | Host | `smtp.gmail.com` |
   | Port | `465` |
   | SSL/TLS | on |

2. In **From Email**, replace `YOUR_SENDER_EMAIL` with the same address.

Then **Save** and **Publish**.

## 4. Test with your own phone

1. On the website, send an enquiry with your mobile number (the one on Telegram) and your email address.
2. As the officer, open that learner, choose **Convert to enrolled**, then **Create login**, and confirm the email. The welcome message arrives by email.
3. Log out and log in with your number. The code arrives on Telegram and by email.

To log in as the officer before this works, ask for a code on the login page and print it (development only):

```powershell
docker compose exec backend python -m app.services.auth +910000000102
```

## 5. Before going live

- **Staff emails:** every owner, officer and instructor needs one, or they depend on Telegram alone. There is no screen for this yet: `UPDATE users SET email = '...' WHERE phone = '...'`.
- **Learners without an email** get no reminders, and a login cannot be created for them. Officers add the address under **Learners → Overview**.
- **n8n must run on a server.** While it runs on a laptop, messages stop when the laptop sleeps.
