"""Message texts by template name.

WhatsApp only lets a business start a chat with a template approved by Meta, so
create each of these there with the same name, text and named parameters.
"""

# Messages a user can switch off, and the preference that does it.
OPTIONAL = {
    "lesson_reminder": "lesson_reminders",
    "lesson_summary": "progress_updates",
    "simulator_result": "progress_updates",
}

MESSAGES = {
    "enquiry_day_1": (
        "Hi {name}, thank you for your enquiry at FirstGear Driving School."
        " Would you like to book a trial lesson? Reply STOP to end these messages."
    ),
    "enquiry_week_1": (
        "Hi {name}, trial lesson slots are open at FirstGear Driving School this week."
        " Reply to pick a time, or STOP to end these messages."
    ),
    "enquiry_week_2": (
        "Hi {name}, this is our last reminder about your FirstGear enquiry."
        " Reply if you still want to learn, or STOP to end these messages."
    ),
    "ll_eligible": (
        "Hi {name}, your learner's licence is now 30 days old, so you can take the"
        " RTO driving test. It expires on {expiry}. Contact us to book the test."
    ),
    "ll_expiring": (
        "Hi {name}, your learner's licence expires on {expiry}."
        " Contact us soon to book your RTO driving test before then."
    ),
    "ll_eligible_staff": (
        "{name} can now take the RTO driving test. Their learner's licence expires"
        " on {expiry}. Please book a slot."
    ),
    "ll_expiring_staff": (
        "The learner's licence of {name} expires on {expiry}."
        " Please book the test or plan a renewal."
    ),
    "lesson_reminder": (
        "Hi {name}, a reminder of your driving lesson on {start}, in {vehicle}."
        " Contact us if you cannot make it."
    ),
    "lesson_summary": (
        "Hi {name}, here is your instructor's note on your lesson of {start}:"
        " {note} See you at the next one."
    ),
    "breakdown_staff": (
        "SOS: {vehicle} has broken down. Location: {location}. Details: {details}."
        " Please confirm which learners to inform."
    ),
    "breakdown_delay": (
        "Hi {name}, the car for your lesson at {start} has broken down."
        " Please wait for our call before you travel. We are sorry for the trouble."
    ),
    "breakdown_new_vehicle": (
        "Hi {name}, because of a breakdown your lesson is now in {vehicle}, at {start}."
        " We are sorry for the trouble."
    ),
    "impact_staff": (
        "SIMULATED DEMO: possible impact on {vehicle} at {time}, {force} g."
        " Location: {location}. Please call the instructor now."
        " The family has not been told."
    ),
    "impact_family": (
        "SIMULATED DEMO: Hi {name}, the instructor has confirmed an impact on"
        " {vehicle} at {time}, during the booking of {learner}."
        " Please call the school for details."
    ),
    # An "authentication" template in Meta, which fixes its text and adds a copy button.
    "login_code": "{code} is your verification code.",
    "booking_confirmed": (
        "Hi {name}, your {what} on {start} is confirmed."
        " Contact us if you cannot make it."
    ),
    "booking_moved": (
        "Hi {name}, your {what} has moved from {previous} to {start}."
        " Contact us if you cannot make it."
    ),
    "rto_passed": (
        "Congratulations {name}, you have passed your RTO driving test! We would love"
        " your review. Ask us about our refresher and two-wheeler courses."
    ),
    "rto_failed": (
        "Hi {name}, you did not pass the RTO driving test this time. Many learners"
        " pass on the next try. Contact us to plan extra lessons and a new test date."
    ),
    "vehicle_due_staff": (
        "{vehicle}: the {paper} is due on {due}. Please renew it and update the date"
        " in the system."
    ),
    "attendance_absent": (
        "Hi {name}, you were marked absent for your {what} on {start}."
        " Contact us if this is wrong or to plan the next one."
    ),
    "simulator_result": (
        "Hi {name}, your simulator session scored {score} out of 100."
        " Sign in to see each exercise."
    ),
    "waitlist_offer": (
        "Hi {name}, a lesson slot has opened on {start}. Sign in to take it before"
        " {until}. The first to confirm gets it."
    ),
    "booking_cancelled": (
        "Hi {name}, your {what} on {start} is cancelled. {note}"
        " Contact us with any questions."
    ),
    "enrolled": (
        "Hi {name}, welcome to FirstGear! You are enrolled in {package}."
        " Contact us to book your first lesson."
    ),
    "payment_received": (
        "Hi {name}, we have received your payment of Rs {amount}. Thank you!"
        " Sign in to see your receipt."
    ),
    "payment_refunded": (
        "Hi {name}, we have recorded a refund of Rs {amount} for you."
        " Contact us with any questions."
    ),
    "document_rejected": (
        "Hi {name}, we could not accept your {document}. Please upload it again."
    ),
    "parent_access_requested": (
        "Hi {name}, {parent} would like to see your lessons and progress at FirstGear."
        " Sign in to allow it."
    ),
    "parent_access_granted": (
        "Hi {name}, {learner} now lets you see their progress at FirstGear."
        " Sign in with this phone number."
    ),
}
