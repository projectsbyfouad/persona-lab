-- Persona Lab — seed data
--
-- Starter personas are upserted on every app start. seed_key identifies these
-- managed rows so deployments can update them without duplicating or replacing
-- user-created personas. Active state, folder placement, and user-added
-- attributes are intentionally preserved.
--
-- Manual apply:
--      psql "$DATABASE_URL" -f db/seed.sql

-- Associate starter personas from older installs with stable seed keys. Only
-- adopt a matching row when its name is unique, avoiding unrelated user rows.
WITH seed_personas(seed_key, name) AS (
    VALUES
        ('starter-aisha-rahman', 'Aisha Rahman'),
        ('starter-marcus-chen', 'Marcus Chen'),
        ('starter-elena-vasquez', 'Elena Vasquez'),
        ('starter-james-oconnor', 'James O''Connor'),
        ('starter-priya-kapoor', 'Priya Kapoor'),
        ('starter-tom-bradley', 'Tom Bradley'),
        ('starter-sofia-mendez', 'Sofia Mendez'),
        ('starter-david-kim', 'David Kim'),
        ('starter-grace-thompson', 'Grace Thompson'),
        ('starter-omar-hassan', 'Omar Hassan'),
        ('starter-linda-nguyen', 'Linda Nguyen'),
        ('starter-carlos-rivera', 'Carlos Rivera')
)
UPDATE personas AS p
SET seed_key = s.seed_key
FROM seed_personas AS s
WHERE p.name = s.name
  AND p.seed_key IS NULL
  AND (
      SELECT COUNT(*)
      FROM personas AS existing_persona
      WHERE existing_persona.name = s.name
  ) = 1;

INSERT INTO personas (
    seed_key, name, age, gender, occupation, location, education, income_bracket,
    marital_status, tech_savviness, backstory, motivations, biases, communication_style
) VALUES
(
    'starter-aisha-rahman', 'Aisha Rahman', 29, 'woman', 'Product designer', 'Toronto, CA', 'BFA Design',
    '$70k–$90k', 'single', 'high',
    'Moved from consulting to UX after seeing how bad onboarding drives churn. Cares about inclusive design and clear pricing.',
    'Build products people actually understand; reduce friction for non-technical users.',
    'Skeptical of dark patterns and feature bloat; assumes vendors hide costs.',
    'Direct, asks clarifying questions, references real apps she uses.'
),
(
    'starter-marcus-chen', 'Marcus Chen', 42, 'man', 'Small business owner', 'Austin, TX', 'Some college',
    '$90k–$120k', 'married', 'moderate',
    'Runs a landscaping company with 8 employees. Adopted software slowly but relies on QuickBooks and Google Workspace.',
    'Save time on admin, avoid surprise fees, keep tools simple for staff.',
    'Distrusts subscriptions without clear ROI; prefers phone support over chatbots.',
    'Practical, cost-focused, uses concrete examples from his business.'
),
(
    'starter-elena-vasquez', 'Elena Vasquez', 34, 'woman', 'Registered nurse', 'Phoenix, AZ', 'BSN',
    '$60k–$80k', 'married', 'moderate',
    'Works rotating hospital shifts. Uses her phone for everything between shifts.',
    'Reliability, privacy, and tools that work when she is exhausted.',
    'Worried about health data leaks; impatient with complicated signup flows.',
    'Warm but firm; emphasizes time pressure and family obligations.'
),
(
    'starter-james-oconnor', 'James O''Connor', 58, 'man', 'High school teacher', 'Boston, MA', 'M.Ed.',
    '$55k–$70k', 'married', 'low',
    'Teaching history for 25 years. Uses email and district LMS; skeptical of new edtech fads.',
    'Fair pricing for educators, accessibility, no predatory upsells.',
    'Assumes tech companies exploit schools; prefers proven tools.',
    'Thoughtful, long answers, compares new ideas to classroom reality.'
),
(
    'starter-priya-kapoor', 'Priya Kapoor', 26, 'woman', 'Software engineer', 'Seattle, WA', 'MS Computer Science',
    '$120k–$160k', 'single', 'expert',
    'Backend engineer at a mid-size startup. Power user of CLI tools, Notion, and AI assistants.',
    'Speed, good APIs, transparent security practices.',
    'Intolerant of sloppy UX in developer tools; over-indexes on performance.',
    'Precise, technical, mentions edge cases and integration needs.'
),
(
    'starter-tom-bradley', 'Tom Bradley', 47, 'man', 'Sales director', 'Chicago, IL', 'MBA',
    '$130k–$180k', 'divorced', 'moderate',
    'Leads a regional B2B sales team. Lives in CRM and LinkedIn.',
    'Features that help hit quota, mobile access, executive-ready reporting.',
    'Favors tools that look polished in demos; underestimates implementation time.',
    'Confident, outcome-oriented, frames answers around revenue impact.'
),
(
    'starter-sofia-mendez', 'Sofia Mendez', 31, 'woman', 'Freelance photographer', 'Denver, CO', 'BFA Photography',
    '$40k–$60k', 'partnered', 'high',
    'Shoots weddings and brand content. Income is irregular; tracks expenses carefully.',
    'Affordable tools, flexible billing, strong export and client sharing.',
    'Sensitive to price increases; avoids long contracts.',
    'Visual thinker, emotional language, mentions client reactions.'
),
(
    'starter-david-kim', 'David Kim', 38, 'man', 'Financial analyst', 'New York, NY', 'MBA Finance',
    '$100k–$140k', 'married', 'high',
    'Works in corporate FP&A. Spreadsheets power user, cautious about data accuracy.',
    'Audit trails, integrations with Excel/Sheets, defensible numbers.',
    'Assumes marketing claims are inflated; wants proof and benchmarks.',
    'Analytical, structured, quantifies trade-offs.'
),
(
    'starter-grace-thompson', 'Grace Thompson', 63, 'woman', 'Retired librarian', 'Portland, OR', 'MLS',
    '$30k–$45k', 'widowed', 'low',
    'Retired after 30 years in public libraries. Uses iPad for email, photos, and video calls.',
    'Simple interfaces, readable text, respectful support.',
    'Fears being locked out by updates; dislikes jargon.',
    'Polite, detailed, asks what happens if she makes a mistake.'
),
(
    'starter-omar-hassan', 'Omar Hassan', 22, 'man', 'College student', 'Minneapolis, MN', 'Undergraduate',
    '<$20k', 'single', 'high',
    'Studies marketing, works part-time at a cafe. Constantly on TikTok, Discord, and mobile apps.',
    'Free tiers, social proof, shareable experiences.',
    'Chases trends; underestimates long-term costs of subscriptions.',
    'Casual, fast, uses slang and pop culture references.'
),
(
    'starter-linda-nguyen', 'Linda Nguyen', 45, 'woman', 'Operations manager', 'San Jose, CA', 'BS Business',
    '$90k–$110k', 'married', 'moderate',
    'Coordinates logistics for a medical device company. Values process and compliance.',
    'Reliability, role-based permissions, vendor stability.',
    'Risk-averse on new vendors without SOC 2 or references.',
    'Process-minded, mentions stakeholders and rollout plans.'
),
(
    'starter-carlos-rivera', 'Carlos Rivera', 36, 'man', 'Construction foreman', 'Miami, FL', 'Trade certification',
    '$50k–$70k', 'married', 'low',
    'Manages crews on commercial sites. Phone is primary computer on job sites.',
    'Durability, offline access, tools that work with gloves and sun glare.',
    'Skeptical of apps that look flashy but fail in the field.',
    'Blunt, short sentences, focuses on job-site constraints.'
)
ON CONFLICT (seed_key) WHERE seed_key IS NOT NULL
DO UPDATE SET
    name = EXCLUDED.name,
    age = EXCLUDED.age,
    gender = EXCLUDED.gender,
    occupation = EXCLUDED.occupation,
    location = EXCLUDED.location,
    education = EXCLUDED.education,
    income_bracket = EXCLUDED.income_bracket,
    marital_status = EXCLUDED.marital_status,
    tech_savviness = EXCLUDED.tech_savviness,
    backstory = EXCLUDED.backstory,
    motivations = EXCLUDED.motivations,
    biases = EXCLUDED.biases,
    communication_style = EXCLUDED.communication_style;

-- Add starter attributes when missing; preserve any extra attributes added by users.
INSERT INTO persona_attributes (persona_id, category, attribute)
SELECT p.id, v.category, v.attribute
FROM (
    VALUES
        ('starter-aisha-rahman', 'value', 'transparency'),
        ('starter-aisha-rahman', 'preference', 'minimal onboarding'),
        ('starter-aisha-rahman', 'pain_point', 'confusing pricing pages'),
        ('starter-marcus-chen', 'value', 'reliability'),
        ('starter-marcus-chen', 'preference', 'annual billing option'),
        ('starter-marcus-chen', 'pain_point', 'hidden subscription fees'),
        ('starter-elena-vasquez', 'value', 'privacy'),
        ('starter-elena-vasquez', 'pain_point', 'long forms on mobile'),
        ('starter-james-oconnor', 'value', 'fairness'),
        ('starter-james-oconnor', 'pain_point', 'edu pricing that is hard to verify'),
        ('starter-priya-kapoor', 'value', 'performance'),
        ('starter-priya-kapoor', 'interest', 'developer tooling'),
        ('starter-tom-bradley', 'value', 'efficiency'),
        ('starter-tom-bradley', 'preference', 'CRM integrations'),
        ('starter-sofia-mendez', 'pain_point', 'inflexible subscription tiers'),
        ('starter-david-kim', 'value', 'accuracy'),
        ('starter-david-kim', 'trait', 'risk-aware'),
        ('starter-grace-thompson', 'preference', 'large text and clear buttons'),
        ('starter-grace-thompson', 'pain_point', 'account recovery flows'),
        ('starter-omar-hassan', 'interest', 'social sharing'),
        ('starter-omar-hassan', 'preference', 'student discounts'),
        ('starter-linda-nguyen', 'value', 'compliance'),
        ('starter-linda-nguyen', 'trait', 'process-driven'),
        ('starter-carlos-rivera', 'pain_point', 'apps that require constant connectivity')
) AS v(seed_key, category, attribute)
JOIN personas AS p ON p.seed_key = v.seed_key
ON CONFLICT (persona_id, category, attribute) DO NOTHING;
