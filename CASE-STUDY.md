# Case study: an enterprise risk register for a hospital EHR

> Synthetic project. Alderwick Health Systems and Alderwick Chart are fictional.

## The problem

Hospital staff use a cloud-based electronic health record (EHR) to record and track patient care. If it fails or leaks data, patients are affected, not only the company. I wanted to show how a GRC (governance, risk and compliance) analyst turns that situation into a risk register that leaders can act on.

## What I built

A risk register with five risks, each with an owner, controls, a treatment decision and a review history, and a dashboard that summarises them. Live demo: https://darastayscurious.github.io/alderwick-risk-register/ .

## The five risks

1. Cloud storage misconfiguration exposes patient data
2. A subprocessor (outside supplier) breach exposes patient data
3. An AI documentation assistant leaks patient data
4. Ransomware locks hospitals out of the system
5. Privileged access reviews lapse

## How I scored them

Each risk is scored twice: **inherent** (before safeguards) and **residual** (after). Score = likelihood x impact, each 1 to 5, giving 1 to 25. Bands: Low 1-4, Medium 5-9, High 10-16, Critical 17-25. The score is always calculated, never typed in, so it cannot drift from its inputs.

Result: before controls, 5 of 5 risks were High or Critical; after controls, 2 are High and none are Critical. Controls cut the total score by 43%.

## Decisions I made as the analyst

- **High and Critical residual risks cannot be accepted.** They need a dated treatment plan.
- **Accepting a risk needs an approver, an approval date and an expiry within 12 months.** R-005 is accepted for 90 days by the CISO, with a fix planned.
- **Every mitigation action needs an owner and a due date.** A plan without an owner is a wish.
- _Add one decision of your own here and say why you made it._

## Design choices that reflect risk thinking

- No outside network requests and a strict Content Security Policy, because a risk tool should not create risk.
- Data is displayed as text only, so malicious content in a record cannot run.
- Accessibility to WCAG 2.2 AA: keyboard use, screen reader announcements, contrast, text labels alongside colour.
- 200+ automated tests, including the scoring rules and accessibility scans.

## What I checked by hand

_Fill in after your keyboard and screen reader checks: what worked, what you fixed._

## Limits and next steps

- Five synthetic risks, not a real company's data.
- No editing in the browser yet; data lives in one JSON file.
- Next: edit form, CSV export, mapping risks to specific controls in ISO 27001 and HIPAA (verified citations).
