# Booking date timezone handling (#1933)

## How dates are stored

`check_in_date` and `check_out_date` are `date` columns. They hold a calendar date such as `2026-08-01`, with no time or timezone, so there is nothing to convert to UTC.

## Where the shift comes from

The booking detail page (`frontend/app/guest/booking/[id]/page.tsx`) formats these values with `formatDate` in `frontend/lib/utils/format.ts`, which calls `new Date(value)`. JavaScript reads a date-only string as midnight **UTC**, and `Intl.DateTimeFormat` then prints it in the viewer's local timezone. West of UTC this shows the previous day.

## Proposed fix (not applied)

Format date-only values in UTC, for example by adding `timeZone: 'UTC'` to `BOOKING_DATE_FORMAT`. Keep timestamps such as `createdAt` in local time.

This page is the case that was inspected. Other places that display booking dates should be checked the same way.
