# Tables

Written by `scripts/tables.mjs` from the schema file. Do not edit. The reasons are in [DATABASE.md](DATABASE.md).

69 tables. PK is the key, FK a link, UK a value that cannot repeat.
Most tables also name the staff member who wrote the row. Those links are drawn only where they matter.

## All tables on one page

Each colour is one part of the app. [A poster with every column](database.svg) is easier to zoom into, and each part is drawn below.

```mermaid
erDiagram
  direction LR
  classDef area0 fill:#d9eeea,stroke:#0d5c57,color:#12302f
  users:::area0
  doctor_hours:::area0
  doctor_absences:::area0
  settings:::area0
  audit_logs:::area0
  classDef area1 fill:#ffe4da,stroke:#0d5c57,color:#12302f
  guardians:::area1
  patients:::area1
  patient_guardians:::area1
  consents:::area1
  attachments:::area1
  classDef area2 fill:#ebe4ff,stroke:#0d5c57,color:#12302f
  visits:::area2
  queue_days:::area2
  measurements:::area2
  payments:::area2
  ledger_entries:::area2
  classDef area3 fill:#d8f3e2,stroke:#0d5c57,color:#12302f
  consultations:::area3
  consultation_addenda:::area3
  diagnoses:::area3
  allergies:::area3
  classDef area4 fill:#ffe9dc,stroke:#0d5c57,color:#12302f
  drug_families:::area4
  ingredients:::area4
  medicines:::area4
  medicine_ingredients:::area4
  dose_rules:::area4
  medicine_pairs:::area4
  prescriptions:::area4
  prescription_items:::area4
  prescription_templates:::area4
  prescription_template_items:::area4
  classDef area5 fill:#dbe9f8,stroke:#0d5c57,color:#12302f
  vaccines:::area5
  vaccine_schedule:::area5
  vaccine_batches:::area5
  vaccinations:::area5
  stock_moves:::area5
  growth_references:::area5
  classDef area6 fill:#f8dfeb,stroke:#0d5c57,color:#12302f
  messages:::area6
  classDef area7 fill:#fff3c4,stroke:#0d5c57,color:#12302f
  gates:::area7
  gate_calls:::area7
  classDef area8 fill:#dfefdd,stroke:#0d5c57,color:#12302f
  departments:::area8
  services:::area8
  positions:::area8
  position_permissions:::area8
  custom_fields:::area8
  custom_options:::area8
  custom_answers:::area8
  classDef area9 fill:#ffd6e2,stroke:#0d5c57,color:#12302f
  rooms:::area9
  beds:::area9
  admissions:::area9
  bed_stays:::area9
  vital_signs:::area9
  ward_notes:::area9
  ward_medicines:::area9
  ward_doses:::area9
  diseases:::area9
  disease_cases:::area9
  classDef area10 fill:#d3e8ff,stroke:#0d5c57,color:#12302f
  theatres:::area10
  equipment:::area10
  procedures:::area10
  procedure_equipment:::area10
  surgeries:::area10
  surgery_members:::area10
  safety_checks:::area10
  classDef area11 fill:#e8e1f9,stroke:#0d5c57,color:#12302f
  emergency_cases:::area11
  test_types:::area11
  test_orders:::area11
  classDef area12 fill:#e0e7ee,stroke:#0d5c57,color:#12302f
  insurers:::area12
  policies:::area12
  bills:::area12
  bill_lines:::area12
  positions |o--o{ users : position
  departments |o--o{ users : department
  users ||--o{ doctor_hours : doctor
  users ||--o{ doctor_absences : doctor
  guardians |o--o{ audit_logs : guardian
  patient_guardians |o--o| patients : primaryGuardian
  patients ||--o{ patient_guardians : patient
  guardians ||--o{ patient_guardians : guardian
  patient_guardians ||--o{ consents : link
  attachments |o--o{ consents : attachment
  patients ||--o{ attachments : patient
  visits |o--o{ attachments : visit
  patients ||--o{ visits : patient
  users ||--o{ visits : doctor
  users |o--o{ visits : createdBy
  users |o--o{ visits : cancelledBy
  patient_guardians |o--o{ visits : requestedBy
  departments |o--o{ visits : department
  services |o--o{ visits : service
  gates ||--o{ gate_calls : gate
  visits ||--o| measurements : visit
  bills |o--o{ payments : bill
  visits |o--o{ payments : visit
  payments |o--o| payments : reverses
  payments |o--o| payments : billReverses
  visits ||--o| consultations : visit
  consultations ||--o{ consultation_addenda : consultation
  consultations ||--o{ diagnoses : consultation
  patients ||--o{ allergies : patient
  ingredients |o--o{ allergies : ingredient
  drug_families |o--o{ allergies : family
  drug_families |o--o{ ingredients : family
  medicines ||--o{ medicine_ingredients : medicine
  ingredients ||--o{ medicine_ingredients : ingredient
  ingredients ||--o{ dose_rules : ingredient
  ingredients |o--o{ medicine_pairs : ingredient
  drug_families |o--o{ medicine_pairs : family
  ingredients |o--o{ medicine_pairs : otherIngredient
  drug_families |o--o{ medicine_pairs : otherFamily
  consultations ||--o{ prescriptions : consultation
  users ||--o{ prescriptions : doctor
  prescriptions ||--o{ prescription_items : prescription
  medicines |o--o{ prescription_items : medicine
  prescription_templates ||--o{ prescription_template_items : template
  medicines ||--o{ prescription_template_items : medicine
  vaccines ||--o{ vaccine_schedule : vaccine
  vaccines ||--o{ vaccine_batches : vaccine
  patients ||--o{ vaccinations : patient
  vaccines ||--o{ vaccinations : vaccine
  vaccine_batches |o--o{ vaccinations : batch
  visits |o--o{ vaccinations : visit
  vaccine_batches ||--o{ stock_moves : batch
  vaccinations |o--o{ stock_moves : vaccination
  consents ||--o{ messages : consent
  visits |o--o{ messages : visit
  vaccine_schedule |o--o{ messages : schedule
  positions ||--o{ position_permissions : position
  departments |o--o{ services : department
  departments |o--o{ custom_fields : department
  custom_fields ||--o{ custom_options : field
  custom_fields ||--o{ custom_answers : field
  patients |o--o{ custom_answers : patient
  visits |o--o{ custom_answers : visit
  admissions |o--o{ custom_answers : admission
  surgeries |o--o{ custom_answers : surgery
  departments ||--o{ rooms : department
  rooms ||--o{ beds : room
  patients ||--o{ admissions : patient
  departments ||--o{ admissions : department
  admissions ||--o{ bed_stays : admission
  beds ||--o{ bed_stays : bed
  admissions |o--o{ vital_signs : admission
  emergency_cases |o--o{ vital_signs : emergency
  admissions ||--o{ ward_notes : admission
  admissions ||--o{ ward_medicines : admission
  medicines ||--o{ ward_medicines : medicine
  ward_medicines ||--o{ ward_doses : wardMedicine
  admissions ||--o{ disease_cases : admission
  diseases ||--o{ disease_cases : disease
  departments ||--o{ theatres : department
  departments ||--o{ procedures : department
  procedures ||--o{ procedure_equipment : procedure
  equipment ||--o{ procedure_equipment : equipment
  patients ||--o{ surgeries : patient
  admissions |o--o{ surgeries : admission
  procedures ||--o{ surgeries : procedure
  theatres |o--o{ surgeries : theatre
  surgeries ||--o{ surgery_members : surgery
  users ||--o{ surgery_members : user
  surgeries ||--o{ safety_checks : surgery
  patients |o--o{ emergency_cases : patient
  admissions |o--o| emergency_cases : admission
  patients ||--o{ test_orders : patient
  test_types ||--o{ test_orders : testType
  visits |o--o{ test_orders : visit
  admissions |o--o{ test_orders : admission
  emergency_cases |o--o{ test_orders : emergency
  patients ||--o{ policies : patient
  insurers ||--o{ policies : insurer
  patients ||--o{ bills : patient
  admissions |o--o| bills : admission
  policies |o--o{ bills : policy
  bills ||--o{ bill_lines : bill
```

## Staff, settings and the change log

```mermaid
erDiagram
  positions |o--o{ users : position
  departments |o--o{ users : department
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
    int position_id FK
    int department_id FK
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
  departments |o--o{ visits : department
  services |o--o{ visits : service
  visits {
    int id PK
    int patient_id FK
    int doctor_id FK
    visittype type
    visitstatus status
    boolean is_walk_in
    datetime starts_at
    datetime ends_at
    int department_id FK
    int service_id FK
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
  bills |o--o{ payments : bill
  visits |o--o{ payments : visit
  payments |o--o| payments : reverses
  payments |o--o| payments : billReverses
  payments {
    int id PK
    int visit_id FK
    int bill_id FK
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
  ingredients |o--o{ medicine_pairs : ingredient
  drug_families |o--o{ medicine_pairs : family
  ingredients |o--o{ medicine_pairs : otherIngredient
  drug_families |o--o{ medicine_pairs : otherFamily
  medicine_pairs {
    int id PK
    string pair_key UK
    int ingredient_id FK
    int family_id FK
    int other_ingredient_id FK
    int other_family_id FK
    boolean is_forbidden
    int days_after
    string risk_ar
    string risk_en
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

## What each place sets up itself

```mermaid
erDiagram
  departments {
    int id PK
    string name_ar
    string name_en
    departmentkind kind
    string location
    boolean is_active
  }
  departments |o--o{ services : department
  services {
    int id PK
    string name_ar
    string name_en
    int department_id FK
    decimal price
    int minutes
    boolean is_active
  }
  positions {
    int id PK
    string name_ar
    string name_en UK
    boolean is_active
  }
  positions ||--o{ position_permissions : position
  position_permissions {
    int position_id PK, FK
    string permission PK
  }
  departments |o--o{ custom_fields : department
  custom_fields {
    int id PK
    formplace place
    int department_id FK
    string name_ar
    string name_en
    fieldkind kind
    string unit
    decimal minimum
    decimal maximum
    boolean is_required
    boolean is_medical
    int position
    boolean is_active
  }
  custom_fields ||--o{ custom_options : field
  custom_options {
    int id PK
    int field_id FK
    string name_ar
    string name_en
    boolean is_active
  }
  custom_fields ||--o{ custom_answers : field
  patients |o--o{ custom_answers : patient
  visits |o--o{ custom_answers : visit
  admissions |o--o{ custom_answers : admission
  surgeries |o--o{ custom_answers : surgery
  custom_answers {
    int id PK
    int field_id FK
    int patient_id FK
    int visit_id FK
    int admission_id FK
    int surgery_id FK
    string value
    int saved_by_id FK
    datetime saved_at
  }
```

## Beds and the ward

```mermaid
erDiagram
  departments ||--o{ rooms : department
  rooms {
    int id PK
    int department_id FK
    string name
    roomkind kind
    roomguests guests
    decimal night_price
    boolean is_active
  }
  rooms ||--o{ beds : room
  beds {
    int id PK
    int room_id FK
    string label
    bedstate state
    datetime disinfected_at
  }
  patients ||--o{ admissions : patient
  departments ||--o{ admissions : department
  admissions {
    int id PK
    int patient_id FK
    int open_patient_id UK
    int department_id FK
    int doctor_id FK
    admissionkind kind
    admissionstatus status
    string reason
    roomkind room_kind
    int priority
    decimal weight_kg
    datetime expected_from
    datetime expected_to
    datetime admitted_at
    datetime ended_at
    admissionoutcome outcome
    string summary
    int created_by_id FK
    int version
    datetime created_at
  }
  admissions ||--o{ bed_stays : admission
  beds ||--o{ bed_stays : bed
  bed_stays {
    int id PK
    int admission_id FK
    int bed_id FK
    staystatus status
    int occupied_bed_id UK
    int open_admission_id UK
    datetime starts_at
    datetime ends_at
    decimal night_price
    int placed_by_id FK
  }
  admissions |o--o{ vital_signs : admission
  emergency_cases |o--o{ vital_signs : emergency
  vital_signs {
    int id PK
    int admission_id FK
    int emergency_id FK
    int respiration
    int oxygen
    boolean on_oxygen
    int systolic
    int diastolic
    int pulse
    consciousness consciousness
    decimal temperature_c
    int pain
    int score
    int taken_by_id FK
    datetime taken_at
  }
  admissions ||--o{ ward_notes : admission
  ward_notes {
    int id PK
    int admission_id FK
    int author_id FK
    string note
    datetime created_at
  }
  admissions ||--o{ ward_medicines : admission
  medicines ||--o{ ward_medicines : medicine
  ward_medicines {
    int id PK
    int admission_id FK
    int medicine_id FK
    decimal amount_per_dose
    int every_hours
    datetime starts_at
    datetime ends_at
    string instructions
    string override_reason
    int ordered_by_id FK
    datetime stopped_at
    string stop_reason
  }
  ward_medicines ||--o{ ward_doses : wardMedicine
  ward_doses {
    int id PK
    int ward_medicine_id FK
    datetime due_at
    dosestate state
    string note
    int done_by_id FK
    datetime done_at
  }
  diseases {
    int id PK
    string name_ar
    string name_en UK
    diseasespread spread
    int hidden_days
    int watch_days
    int surface_days
    boolean is_active
  }
  admissions ||--o{ disease_cases : admission
  diseases ||--o{ disease_cases : disease
  disease_cases {
    int id PK
    int admission_id FK
    int disease_id FK
    datetime contagious_from
    datetime found_at
    string note
    int recorded_by_id FK
    datetime withdrawn_at
    string withdraw_reason
    datetime created_at
  }
```

## Surgery

```mermaid
erDiagram
  departments ||--o{ theatres : department
  theatres {
    int id PK
    int department_id FK
    string name UK
    int open_minute
    int close_minute
    int turnover_minutes
    boolean is_active
  }
  equipment {
    int id PK
    string name_ar
    string name_en UK
    int count
  }
  departments ||--o{ procedures : department
  procedures {
    int id PK
    int department_id FK
    string name_ar
    string name_en
    int minutes
    decimal price
    boolean has_side
    boolean is_active
  }
  procedures ||--o{ procedure_equipment : procedure
  equipment ||--o{ procedure_equipment : equipment
  procedure_equipment {
    int procedure_id PK, FK
    int equipment_id PK, FK
  }
  patients ||--o{ surgeries : patient
  admissions |o--o{ surgeries : admission
  procedures ||--o{ surgeries : procedure
  theatres |o--o{ surgeries : theatre
  surgeries {
    int id PK
    int patient_id FK
    int admission_id FK
    int procedure_id FK
    int surgeon_id FK
    bodyside side
    urgency urgency
    surgerystatus status
    datetime wanted_by
    int minutes
    decimal price
    string note
    int theatre_id FK
    datetime starts_at
    datetime ends_at
    datetime entered_at
    datetime left_at
    datetime completed_at
    string report
    string cancel_reason
    int created_by_id FK
    datetime created_at
    int version
  }
  surgeries ||--o{ surgery_members : surgery
  surgery_members {
    int surgery_id PK, FK
    int user_id PK, FK
    teampart part
  }
  surgeries ||--o{ safety_checks : surgery
  safety_checks {
    int surgery_id PK, FK
    safetystep step
    string item PK
    int done_by_id FK
    datetime done_at
  }
```

## Emergency and tests

```mermaid
erDiagram
  patients |o--o{ emergency_cases : patient
  admissions |o--o| emergency_cases : admission
  emergency_cases {
    int id PK
    int patient_id FK
    string known_as
    string complaint
    emergencystatus status
    int level
    int advised
    datetime arrived_at
    datetime triaged_at
    int triaged_by_id FK
    int doctor_id FK
    datetime seen_at
    datetime closed_at
    emergencyoutcome outcome
    string note
    int admission_id FK, UK
    int created_by_id FK
    int version
  }
  test_types {
    int id PK
    testkind kind
    string name_ar
    string name_en UK
    string unit
    decimal low
    decimal high
    decimal critical_low
    decimal critical_high
    decimal price
    boolean is_active
  }
  patients ||--o{ test_orders : patient
  test_types ||--o{ test_orders : testType
  visits |o--o{ test_orders : visit
  admissions |o--o{ test_orders : admission
  emergency_cases |o--o{ test_orders : emergency
  test_orders {
    int id PK
    int patient_id FK
    int test_type_id FK
    int visit_id FK
    int admission_id FK
    int emergency_id FK
    boolean is_urgent
    orderstatus status
    decimal price
    int ordered_by_id FK
    datetime ordered_at
    datetime taken_at
    decimal value
    string report
    resultflag flag
    datetime done_at
    int done_by_id FK
    datetime read_at
    int read_by_id FK
    int version
  }
```

## Bills and insurance

```mermaid
erDiagram
  insurers {
    int id PK
    string name UK
    string phone
    boolean is_active
  }
  patients ||--o{ policies : patient
  insurers ||--o{ policies : insurer
  policies {
    int id PK
    int patient_id FK
    int insurer_id FK
    string member_number
    decimal percent
    decimal bill_limit
    datetime ends_on
  }
  patients ||--o{ bills : patient
  admissions |o--o| bills : admission
  policies |o--o{ bills : policy
  bills {
    int id PK
    int patient_id FK
    int admission_id FK, UK
    int policy_id FK
    billstatus status
    decimal total
    decimal insurer_share
    datetime issued_at
    claimstatus claim
    string claim_note
    int created_by_id FK
    datetime created_at
    int version
  }
  bills ||--o{ bill_lines : bill
  bill_lines {
    int id PK
    int bill_id FK
    billlinekind kind
    string title
    int quantity
    decimal price
    string source UK
  }
```

## Frequent queries and their indexes

Tested on every run in P0-09, and with 100,000 patients in P9-05.

| Query | Index |
| --- | --- |
| Families waiting at the entrance | `gate_calls_answered_at_created_at_idx` |
| A doctor's day | `visits_doctor_id_starts_at_idx` |
| The clinic's day | `visits_starts_at_status_checked_in_at_called_at_idx` |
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
| The day's payments | `payments_paid_at_amount_idx` |
| Payments of a visit | `payments_visit_id_fkey` |
| A patient's active allergies | `allergies_patient_id_ended_at_idx` |
| A doctor's month of prescriptions | `prescriptions_doctor_id_created_at_idx` |
| Messages to send now | `messages_status_send_at_idx` |
| The history of one file | `audit_logs_subject_type_subject_id_idx` |
| What the staff did this month | `audit_logs_created_at_idx` |
| Illnesses of the last weeks | `consultations_signed_at_idx` |
| Doses given in a month | `vaccinations_given_on_idx` |
| Who waits for a bed | `admissions_status_priority_expected_from_idx` |
| A patient's stays | `admissions_patient_id_created_at_idx` |
| The plans of a bed | `bed_stays_bed_id_status_starts_at_idx` |
| Who is in bed now | `bed_stays_status_starts_at_idx` |
| The visits of a month, for a report | `visits_starts_at_status_checked_in_at_called_at_idx` |
| Everyone who lay in a bed | `bed_stays_bed_id_status_starts_at_idx` |
| The major diseases of a stay | `disease_cases_admission_id_idx` |
| The major diseases of the last months | `disease_cases_found_at_idx` |
| The last signs of a stay | `vital_signs_admission_id_taken_at_idx` |
| The medicines of a stay | `ward_medicines_admission_id_ends_at_idx` |
| The doses already given | `ward_doses_ward_medicine_id_due_at_key` |
| A day in the theatres | `surgeries_starts_at_idx` |
| Surgeries that wait for a time | `surgeries_status_wanted_by_idx` |
| A patient's surgeries | `surgeries_patient_id_created_at_idx` |
| Who is in the emergency department | `emergency_cases_status_arrived_at_idx` |
| What the laboratory still has to do | `test_orders_status_is_urgent_ordered_at_idx` |
| A patient's tests | `test_orders_patient_id_ordered_at_idx` |
| Results that a doctor has not read | `test_orders_ordered_by_id_read_at_done_at_idx` |
| Bills that are still open | `bills_status_created_at_idx` |
| Claims at the insurers | `bills_claim_issued_at_idx` |
| A patient's insurance | `policies_patient_id_ends_on_idx` |
