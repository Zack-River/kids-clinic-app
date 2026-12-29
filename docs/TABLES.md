# Tables

Written by `scripts/tables.mjs` from the schema file. Do not edit. The reasons are in [DATABASE.md](DATABASE.md).

37 tables. PK is the key, FK a link, UK a value that cannot repeat.
Most tables also name the staff member who wrote the row. Those links are drawn only where they matter.

## Staff, settings and the change log

```mermaid
erDiagram
  users {
    int id PK
    role role
    string name
    string title
    string license_number
    string username UK
    string password_hash
    boolean must_change_password
    boolean is_practitioner
    boolean is_active
    string two_step_secret
    datetime two_step_confirmed_at
    datetime last_login_at
    datetime created_at
    datetime updated_at
  }
  users ||--o{ doctor_hours : doctor
  doctor_hours {
    int id PK
    int doctor_id FK
    int weekday
    int start_minute
    int end_minute
    int slot_minutes
  }
  users ||--o{ doctor_absences : doctor
  doctor_absences {
    int id PK
    int doctor_id FK
    datetime starts_on
    datetime ends_on
    string reason
  }
  settings {
    string key PK
    string value
    datetime updated_at
  }
  users |o--o{ audit_logs : user
  guardians |o--o{ audit_logs : guardian
  audit_logs {
    bigint id PK
    int user_id FK
    int guardian_id FK
    string actor_name
    string action
    string subject_type
    int subject_id
    json old_values
    json new_values
    string ip
    datetime created_at
  }
```

## Families

```mermaid
erDiagram
  guardians {
    int id PK
    string full_name
    string search_name
    string phone UK
    string second_phone
    string address
    int version
    datetime archived_at
    datetime created_at
    datetime updated_at
  }
  patient_guardians |o--o| patients : primaryGuardian
  patients {
    int id PK, FK
    string full_name
    string search_name
    datetime birth_date
    sex sex
    string blood_type
    string chronic_conditions
    string current_medicines
    datetime allergies_reviewed_at
    int primary_guardian_id FK
    int version
    datetime archived_at
    datetime created_at
    datetime updated_at
  }
  patients ||--o{ patient_guardians : patient
  guardians ||--o{ patient_guardians : guardian
  patient_guardians {
    int patient_id PK, FK
    int guardian_id PK, FK
    relationship relationship
    boolean can_consent
  }
  patient_guardians ||--o{ consents : link
  attachments |o--o{ consents : attachment
  consents {
    int id PK
    int patient_id FK
    int guardian_id FK
    consentpurpose purpose
    string wording_version
    datetime given_at
    datetime withdrawn_at
    int attachment_id FK
    int recorded_by_id FK
  }
  patients ||--o{ attachments : patient
  visits |o--o{ attachments : visit
  attachments {
    int id PK
    int patient_id FK
    int visit_id FK
    attachmentkind kind
    string title
    string path UK
    string mime_type
    int size_bytes
    string sha256
    int uploaded_by_id FK
    datetime archived_at
    datetime created_at
  }
```

## Visits and money

```mermaid
erDiagram
  patients ||--o{ visits : patient
  users ||--o{ visits : doctor
  users |o--o{ visits : createdBy
  users |o--o{ visits : cancelledBy
  patient_guardians |o--o{ visits : requestedBy
  visits {
    int id PK
    int patient_id FK
    int doctor_id FK
    visittype type
    visitstatus status
    boolean is_walk_in
    datetime starts_at
    datetime ends_at
    decimal fee
    string note
    datetime queue_date
    int queue_number
    datetime checked_in_at
    datetime called_at
    datetime completed_at
    datetime cancelled_at
    int cancelled_by_id FK
    string cancel_reason
    int created_by_id FK
    int requested_by_id FK
    int version
    datetime created_at
    datetime updated_at
  }
  queue_days {
    datetime day PK
    int last_number
  }
  visits ||--o| measurements : visit
  measurements {
    int id PK
    int visit_id FK, UK
    decimal weight_kg
    decimal height_cm
    decimal head_cm
    decimal temperature_c
    int taken_by_id FK
    datetime taken_at
    int version
  }
  visits ||--o{ payments : visit
  payments |o--o| payments : reverses
  payments {
    int id PK
    int visit_id FK
    decimal amount
    paymentmethod method
    string note
    string request_key UK
    int reverses_id FK, UK
    int taken_by_id FK
    datetime paid_at
  }
  ledger_entries {
    int id PK
    entrytype type
    string title
    decimal amount
    datetime entry_date
    string note
    int created_by_id FK
    datetime voided_at
    int voided_by_id FK
    string void_reason
    datetime created_at
  }
```

## Medical notes

```mermaid
erDiagram
  visits ||--o| consultations : visit
  consultations {
    int id PK
    int visit_id FK, UK
    int doctor_id FK
    string symptoms
    string examination
    string plan
    datetime follow_up_on
    datetime signed_at
    int version
    datetime created_at
    datetime updated_at
  }
  consultations ||--o{ consultation_addenda : consultation
  consultation_addenda {
    int id PK
    int consultation_id FK
    int author_id FK
    string note
    datetime created_at
  }
  consultations ||--o{ diagnoses : consultation
  diagnoses {
    int id PK
    int consultation_id FK
    int position
    string label
    string icd_code
  }
  patients ||--o{ allergies : patient
  ingredients |o--o{ allergies : ingredient
  drug_families |o--o{ allergies : family
  allergies {
    int id PK
    int patient_id FK
    string substance
    int ingredient_id FK
    int family_id FK
    string reaction
    severity severity
    datetime noted_on
    int recorded_by_id FK
    datetime ended_at
    string ended_reason
    datetime created_at
  }
```

## Medicines and prescriptions

```mermaid
erDiagram
  drug_families {
    int id PK
    string name UK
  }
  drug_families |o--o{ ingredients : family
  ingredients {
    int id PK
    string name UK
    int family_id FK
    boolean is_antibiotic
  }
  medicines {
    int id PK
    string name
    medicineform form
    route route
    string strength_label
    decimal per_amount
    boolean is_active
  }
  medicines ||--o{ medicine_ingredients : medicine
  ingredients ||--o{ medicine_ingredients : ingredient
  medicine_ingredients {
    int medicine_id PK, FK
    int ingredient_id PK, FK
    decimal strength_mg
  }
  ingredients ||--o{ dose_rules : ingredient
  dose_rules {
    int id PK
    int ingredient_id FK
    route route
    int min_age_days
    int max_age_days
    decimal min_mg_kg_day
    decimal max_mg_kg_day
    decimal max_mg_day
    string source
    int approved_by_id FK
    datetime approved_at
  }
  consultations ||--o{ prescriptions : consultation
  users ||--o{ prescriptions : doctor
  prescriptions {
    int id PK
    int consultation_id FK
    int doctor_id FK
    decimal weight_kg
    string verify_code UK
    string note
    datetime allergies_checked_at
    datetime dispensed_at
    datetime cancelled_at
    string cancel_reason
    int version
    datetime created_at
    datetime updated_at
  }
  prescriptions ||--o{ prescription_items : prescription
  medicines |o--o{ prescription_items : medicine
  prescription_items {
    int id PK
    int prescription_id FK
    int position
    int medicine_id FK
    string medicine_name
    decimal amount_per_dose
    string dose_text
    int times_per_day
    int duration_days
    string instructions
    string antibiotic_reason
    string override_reason
  }
  prescription_templates {
    int id PK
    int doctor_id FK
    string name
    string note
    datetime updated_at
  }
  prescription_templates ||--o{ prescription_template_items : template
  medicines ||--o{ prescription_template_items : medicine
  prescription_template_items {
    int id PK
    int template_id FK
    int position
    int medicine_id FK
    decimal amount_per_dose
    decimal amount_per_kg
    int times_per_day
    int duration_days
    string instructions
  }
```

## Vaccines and growth

```mermaid
erDiagram
  vaccines {
    int id PK
    string name UK
    string category
    string manufacturer
    boolean is_active
    boolean is_live
  }
  vaccines ||--o{ vaccine_schedule : vaccine
  vaccine_schedule {
    int id PK
    int vaccine_id FK
    int dose_number
    int due_age_days
    int min_age_days
    int min_gap_days
    boolean is_compulsory
    string source
    datetime valid_from
    int approved_by_id FK
    datetime approved_at
  }
  vaccines ||--o{ vaccine_batches : vaccine
  vaccine_batches {
    int id PK
    int vaccine_id FK
    string batch_number
    datetime expires_on
  }
  patients ||--o{ vaccinations : patient
  vaccines ||--o{ vaccinations : vaccine
  vaccine_batches |o--o{ vaccinations : batch
  visits |o--o{ vaccinations : visit
  vaccinations {
    int id PK
    int patient_id FK
    int vaccine_id FK
    int dose_number
    datetime given_on
    boolean given_elsewhere
    int batch_id FK
    int given_by_id FK
    int recorded_by_id FK
    int visit_id FK
    string note
    datetime voided_at
    string void_reason
    int version
    datetime created_at
  }
  vaccine_batches ||--o{ stock_moves : batch
  vaccinations |o--o{ stock_moves : vaccination
  stock_moves {
    int id PK
    int batch_id FK
    int change_by
    stockreason reason
    int vaccination_id FK
    string note
    int user_id FK
    datetime created_at
  }
  growth_references {
    growthindicator indicator PK
    sex sex PK
    int age_days PK
    decimal l
    decimal m
    decimal s
  }
```

## Reminders

```mermaid
erDiagram
  consents ||--o{ messages : consent
  visits |o--o{ messages : visit
  vaccine_schedule |o--o{ messages : schedule
  messages {
    int id PK
    int patient_id FK
    int guardian_id FK
    int consent_id FK
    int visit_id FK
    int schedule_id FK
    channel channel
    string template
    datetime send_at
    messagestatus status
    datetime sent_at
    string provider_ref
    string error
    string dedupe_key UK
    datetime created_at
  }
```

## The entrance

```mermaid
erDiagram
  gates {
    int id PK
    string name
    string key_hash UK
    int opened_by_id FK
    datetime opened_at
    datetime seen_at
    datetime closed_at
  }
  gates ||--o{ gate_calls : gate
  gate_calls {
    int id PK
    int gate_id FK
    gatecallkind kind
    datetime created_at
    datetime answered_at
    int answered_by_id FK
  }
```

## Frequent queries and their indexes

Tested on every run in P0-09, and with 100,000 patients in P9-05.

| Query | Index |
| --- | --- |
| Families waiting at the entrance | `gate_calls_answered_at_created_at_idx` |
| A doctor's day | `visits_doctor_id_starts_at_idx` |
| The clinic's day | `visits_starts_at_idx` |
| Requests waiting for reception | `visits_status_starts_at_idx` |
| Today's waiting room | `visits_queue_date_queue_number_key` |
| A patient's visits | `visits_patient_id_starts_at_idx` |
| A patient by name | `patients_search_name_idx` |
| A guardian by name | `guardians_search_name_idx` |
| A guardian by phone | `guardians_phone_key` |
| A guardian by second phone | `guardians_second_phone_idx` |
| The patients of a guardian | `patient_guardians_guardian_id_fkey` |
| A patient's vaccines | `vaccinations_patient_id_vaccine_id_dose_number_key` |
| Doses left in a batch | `stock_moves_batch_id_change_by_idx` |
| Batches that expire soon | `vaccine_batches_expires_on_idx` |
| The day's payments | `payments_paid_at_idx` |
| Payments of a visit | `payments_visit_id_fkey` |
| A patient's active allergies | `allergies_patient_id_ended_at_idx` |
| A doctor's month of prescriptions | `prescriptions_doctor_id_created_at_idx` |
| Messages to send now | `messages_status_send_at_idx` |
| The history of one file | `audit_logs_subject_type_subject_id_idx` |
| What the staff did this month | `audit_logs_created_at_idx` |
| Illnesses of the last weeks | `consultations_signed_at_idx` |
| Doses given in a month | `vaccinations_given_on_idx` |
