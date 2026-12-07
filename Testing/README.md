# BatchBite – Testing

Each module was tested in Google Chrome with the frontend connected to the team backend, using scripts that click through the real pages the way a user would, plus direct API checks for the backend rules. The test registers for each module are below. To repeat any test by hand, follow **Try the full order journey** in the main README.

| Module | Owner | Test cases | Result |
|---|---|---|---|
| Accounts and authentication | Malaak | Phase 3: 53 (AC-01 to AC-53), see `Phase3-Accounts-Authentication.md` (Phase 2: see the Phase 2 report) | All pass |
| Products, batches and ordering | Shaikha | Phase 3: 26 (PR-01 to PR-26), see `Phase3-Products-Batches-Ordering.md` (Phase 2: 13, see the Phase 2 report) | All pass |
| Pickup and order management | Marwa | 24 (PO-01 to PO-24), below | All pass |
| Kitchen dashboard and notifications | Aaya | see `Documentation/Modules/KITCHEN-MODULE.md` | |
| Full journey and setup (integration) | Team | 15 (IT-01 to IT-15), below | All pass |
| Roles, sign-up and switching accounts | Team | 16 (RS-01 to RS-16), below | All pass |
| Product photos | Team | 4 (PH-01 to PH-04), below | All pass |

## Pickup and Order Management (Marwa)

Tested on 15 November 2026 on a fresh database set up exactly as in the README.

| ID | Test case | Input / steps | Expected result | Result |
|---|---|---|---|---|
| PO-01 | Slot date from batch | Owner opens Pickup Slots and picks a batch | Pickup date filled in from the batch and can't be changed | Pass |
| PO-02 | End before start | Start 12:00, end 11:00 | "The end time must be after the start time" under End time; nothing saved | Pass |
| PO-03 | Add slot | Start 12:00, end 12:30, maximum 1 | Slot saved and shown as 0 / 1 booked; next time (12:30 to 13:00) suggested | Pass |
| PO-04 | Double submission | Double-click Add slot | Exactly one slot saved (FR-21) | Pass |
| PO-05 | Overlapping slot | Add 12:15 to 12:45 in the same batch | "This overlaps the 12:00 PM to 12:30 PM slot"; nothing saved | Pass |
| PO-06 | Full slot (FR-13) | Second customer orders into the 1-order slot | Backend refuses: "Pickup slot is unavailable"; slot shown as Full | Pass |
| PO-07 | Order history (FR-16) | Customer with 3 orders opens My Orders | All 3 orders with items, notes, total, pickup time and payment status | Pass |
| PO-08 | Status tracker (FR-14) | Open My Orders after each status change | Tracker shows the current step and the time of each completed step | Pass |
| PO-09 | Change quantity (FR-22) | Change order from 1 to 4 | New total shown while typing (BD 18.00); saved; extra charge shown (simulated) | Pass |
| PO-10 | Cancel order (FR-11) | Cancel a Confirmed order and confirm | Status Cancelled; slot place released (2 → 1 booked); refund shown (simulated) | Pass |
| PO-11 | Filters | Choose "Collected and cancelled" | Only finished orders shown | Pass |
| PO-12 | Pickup QR code (FR-25) | Click Show pickup code | QR code and the order's unique code shown | Pass |
| PO-13 | Owner dashboard (FR-17) | Owner opens Owner Dashboard | All orders, including cancelled, with customer, items, pickup and total | Pass |
| PO-14 | Counts by status | Same as above | Confirmed, Preparing, Ready, Collected and Cancelled counts match the orders | Pass |
| PO-15 | Valid status steps (FR-15) | Mark Preparing, then Mark Ready | Each click moves one step only; the customer is notified when Ready | Pass |
| PO-16 | Late cancellation | Customer tries to cancel a Ready order | Backend refuses; Cancel button not shown | Pass |
| PO-17 | Wrong pickup code | Verify pickup with "wrongcode" | "Invalid pickup code"; order stays Ready | Pass |
| PO-18 | Correct pickup code | Paste the customer's code | Order becomes Collected on both pages | Pass |
| PO-19 | Code used twice | Verify the same code again | "Pickup code has already been used" | Pass |
| PO-20 | Status filter | Filter the dashboard by Cancelled | Only the cancelled order shown | Pass |
| PO-21 | Role restriction (pages) | Customer opens Owner Dashboard; Owner opens My Orders | Access Denied page for both | Pass |
| PO-22 | Another customer's orders | Customer B's token calls GET /customers/A/orders | Backend refuses (403) | Pass |
| PO-23 | Protect order history | Administrator deletes a customer who has orders | Refused (409); told to deactivate instead | Pass |
| PO-24 | Mobile layout | My Orders at 390 px width | No horizontal scrolling; no browser console errors on any page | Pass |

## Full journey and setup (integration)

Tested on 15 November 2026 by downloading the repository, following the README exactly, and then using only the app in the browser (no other commands).

| ID | Test case | Input / steps | Expected result | Result |
|---|---|---|---|---|
| IT-01 | One-command start | In the repository folder: `npm install`, then `npm start` | One server; app opens at http://localhost:3000; `backend/data` created automatically | Pass |
| IT-02 | First-run setup in the browser | Open http://localhost:3000 on a fresh download | Setup page opens; Administrator created and signed in; no terminal step | Pass |
| IT-03 | Roles from the app | Sign up a Business Owner and a Customer; the Business Owner creates a Kitchen Staff login | Each role sees only its tools; no "Being integrated" cards | Pass |
| IT-04 | Recipe in the app | Owner clicks Recipe, adds Flour 300 g and Chocolate 200 g, makes 6 | Recipe saved; new ingredients added with their stock; card shows "Recipe added" | Pass |
| IT-05 | Recipe validation | New ingredient with no stock entered | "Enter how much Chocolate you have in stock"; nothing saved | Pass |
| IT-06 | Recipe versions (FR-23) | Save a new recipe for the same variant | Old version kept but inactive; new version active | Pass |
| IT-07 | Order with recipe (FR-10) | Customer orders 2 of a product whose recipe makes 6 | Order placed; 100 g Flour reserved | Pass |
| IT-08 | Order without recipe | Customer orders a variant with no recipe | Order placed with no ingredient reservation (no "Active recipe not found") | Pass |
| IT-09 | Stock used when preparing | Kitchen moves the order to Preparing | Reserved Flour taken from stock (5000 → 4900 g) | Pass |
| IT-10 | Stock released on cancel (FR-11) | Customer cancels an order with a recipe | Reserved ingredients released | Pass |
| IT-11 | Production task priority | Kitchen adds a High task, changes it to Low, completes it | Saved with each change; status Completed | Pass |
| IT-12 | Data kept between sessions | Restart the backend | Users, products, orders and tasks still there (`backend/data`) | Pass |
| IT-13 | Setup closes after first use | Open setup.html again, or call POST /api/setup/admin when an Administrator exists | Sent to Log in; backend refuses (403) | Pass |
| IT-14 | Setup validation | Short password, bad email, passwords that don't match | Error under the right field; nothing saved | Pass |
| IT-15 | Developer files hidden | Open /tools/create-admin.js and /dev-server.js in the browser | Not found (404) | Pass |

## Roles, sign-up and switching accounts

| ID | Test case | Input / steps | Expected result | Result |
|---|---|---|---|---|
| RS-01 | Role choice on login | Open the login page | "Who are you?" with Customer, Business Owner, Kitchen Staff and Administrator | Pass |
| RS-02 | Who can sign up | Choose each role | Sign up link for Customer and Business Owner only; Kitchen Staff and Administrator see how their account is created | Pass |
| RS-03 | Business Owner sign-up | Choose Business Owner, Sign up | Sign-up page has Business Owner selected; account created; login page has Business Owner selected | Pass |
| RS-04 | Owner creates Kitchen Staff | Kitchen Staff page: name, email, password | Staff login created and listed with its user ID | Pass |
| RS-05 | Duplicate staff email | Use an email that already exists | "An account with this email already exists"; nothing saved | Pass |
| RS-06 | Wrong role chosen | Kitchen Staff email with "Customer" selected | "This is a Kitchen Staff account. Choose "Kitchen Staff" above"; not signed in | Pass |
| RS-07 | Switch account list | Sign in as all four roles, click Switch | All four accounts listed with their role; current one marked | Pass |
| RS-08 | Switching | Pick Business Owner, then Customer | Header, menu and home tools change to that role in one click | Pass |
| RS-09 | Owner turns off staff | Turn off, then staff tries to log in or is switched to | Login refused; switching sends to the login page | Pass |
| RS-10 | Sign-up rules (server) | POST /register as KitchenStaff or Administrator | Refused (400) | Pass |
| RS-11 | Staff page rules (server) | Customer token calls POST /owner/staff | Refused (403) | Pass |
| RS-12 | Log out | Log out of one account, open Switch | That account is no longer listed; others still are | Pass |
| RS-13 | Administrator needs password | From the Customer, Switch and pick the Administrator | Asks for the Administrator password; the row shows a lock | Pass |
| RS-14 | Wrong Administrator password | Enter a wrong password | "That password is not correct"; you stay in the Customer account | Pass |
| RS-15 | Asks every time | Switch to Administrator, back to Customer, then to Administrator again | Password asked again; Customer and other roles need no password | Pass |
| RS-16 | Old Administrator session ended | After switching away, reuse the old Administrator token | Refused by the server (403); the token is never kept in the browser | Pass |

## Product photos

| ID | Test case | Input / steps | Expected result | Result |
|---|---|---|---|---|
| PH-01 | Upload a photo | Add product, click Upload photo, choose a 1.4 MB PNG | Preview shown; photo resized in the browser to about 110 KB and saved with the product | Pass |
| PH-02 | Photo on product card | Save the product | Photo shown at the top of the product card | Pass |
| PH-03 | Wrong file type | Choose a .txt file | "Choose a photo (JPG, PNG or WebP)"; the current photo is kept | Pass |
| PH-04 | Customer view | Customer opens Browse Batches | Photo shown next to the product | Pass |
