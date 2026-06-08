-- Persona Lab — seed data
--
-- What: Sample personas for local development and first Railway deploy.
-- Why: Empty database blocks the UI; a starter library enables immediate research experiments.
-- How: Loaded automatically on first deploy when personas is empty, or manually:
--      psql "$DATABASE_URL" -f db/seed.sql

INSERT INTO personas (
    name, age, gender, occupation, location, education, income_bracket,
    marital_status, tech_savviness, backstory, motivations, biases, communication_style
) VALUES
(
    'Aisha Rahman', 29, 'woman', 'Product designer', 'Toronto, CA', 'BFA Design',
    '$70k–$90k', 'single', 'high',
    'Moved from consulting to UX after seeing how bad onboarding drives churn. Cares about inclusive design and clear pricing.',
    'Build products people actually understand; reduce friction for non-technical users.',
    'Skeptical of dark patterns and feature bloat; assumes vendors hide costs.',
    'Direct, asks clarifying questions, references real apps she uses.'
),
(
    'Marcus Chen', 42, 'man', 'Small business owner', 'Austin, TX', 'Some college',
    '$90k–$120k', 'married', 'moderate',
    'Runs a landscaping company with 8 employees. Adopted software slowly but relies on QuickBooks and Google Workspace.',
    'Save time on admin, avoid surprise fees, keep tools simple for staff.',
    'Distrusts subscriptions without clear ROI; prefers phone support over chatbots.',
    'Practical, cost-focused, uses concrete examples from his business.'
),
(
    'Elena Vasquez', 34, 'woman', 'Registered nurse', 'Phoenix, AZ', 'BSN',
    '$60k–$80k', 'married', 'moderate',
    'Works rotating hospital shifts. Uses her phone for everything between shifts.',
    'Reliability, privacy, and tools that work when she is exhausted.',
    'Worried about health data leaks; impatient with complicated signup flows.',
    'Warm but firm; emphasizes time pressure and family obligations.'
),
(
    'James O''Connor', 58, 'man', 'High school teacher', 'Boston, MA', 'M.Ed.',
    '$55k–$70k', 'married', 'low',
    'Teaching history for 25 years. Uses email and district LMS; skeptical of new edtech fads.',
    'Fair pricing for educators, accessibility, no predatory upsells.',
    'Assumes tech companies exploit schools; prefers proven tools.',
    'Thoughtful, long answers, compares new ideas to classroom reality.'
),
(
    'Priya Kapoor', 26, 'woman', 'Software engineer', 'Seattle, WA', 'MS Computer Science',
    '$120k–$160k', 'single', 'expert',
    'Backend engineer at a mid-size startup. Power user of CLI tools, Notion, and AI assistants.',
    'Speed, good APIs, transparent security practices.',
    'Intolerant of sloppy UX in developer tools; over-indexes on performance.',
    'Precise, technical, mentions edge cases and integration needs.'
),
(
    'Tom Bradley', 47, 'man', 'Sales director', 'Chicago, IL', 'MBA',
    '$130k–$180k', 'divorced', 'moderate',
    'Leads a regional B2B sales team. Lives in CRM and LinkedIn.',
    'Features that help hit quota, mobile access, executive-ready reporting.',
    'Favors tools that look polished in demos; underestimates implementation time.',
    'Confident, outcome-oriented, frames answers around revenue impact.'
),
(
    'Sofia Mendez', 31, 'woman', 'Freelance photographer', 'Denver, CO', 'BFA Photography',
    '$40k–$60k', 'partnered', 'high',
    'Shoots weddings and brand content. Income is irregular; tracks expenses carefully.',
    'Affordable tools, flexible billing, strong export and client sharing.',
    'Sensitive to price increases; avoids long contracts.',
    'Visual thinker, emotional language, mentions client reactions.'
),
(
    'David Kim', 38, 'man', 'Financial analyst', 'New York, NY', 'MBA Finance',
    '$100k–$140k', 'married', 'high',
    'Works in corporate FP&A. Spreadsheets power user, cautious about data accuracy.',
    'Audit trails, integrations with Excel/Sheets, defensible numbers.',
    'Assumes marketing claims are inflated; wants proof and benchmarks.',
    'Analytical, structured, quantifies trade-offs.'
),
(
    'Grace Thompson', 63, 'woman', 'Retired librarian', 'Portland, OR', 'MLS',
    '$30k–$45k', 'widowed', 'low',
    'Retired after 30 years in public libraries. Uses iPad for email, photos, and video calls.',
    'Simple interfaces, readable text, respectful support.',
    'Fears being locked out by updates; dislikes jargon.',
    'Polite, detailed, asks what happens if she makes a mistake.'
),
(
    'Omar Hassan', 22, 'man', 'College student', 'Minneapolis, MN', 'Undergraduate',
    '<$20k', 'single', 'high',
    'Studies marketing, works part-time at a cafe. Constantly on TikTok, Discord, and mobile apps.',
    'Free tiers, social proof, shareable experiences.',
    'Chases trends; underestimates long-term costs of subscriptions.',
    'Casual, fast, uses slang and pop culture references.'
),
(
    'Linda Nguyen', 45, 'woman', 'Operations manager', 'San Jose, CA', 'BS Business',
    '$90k–$110k', 'married', 'moderate',
    'Coordinates logistics for a medical device company. Values process and compliance.',
    'Reliability, role-based permissions, vendor stability.',
    'Risk-averse on new vendors without SOC 2 or references.',
    'Process-minded, mentions stakeholders and rollout plans.'
),
(
    'Carlos Rivera', 36, 'man', 'Construction foreman', 'Miami, FL', 'Trade certification',
    '$50k–$70k', 'married', 'low',
    'Manages crews on commercial sites. Phone is primary computer on job sites.',
    'Durability, offline access, tools that work with gloves and sun glare.',
    'Skeptical of apps that look flashy but fail in the field.',
    'Blunt, short sentences, focuses on job-site constraints.'
);

-- Multi-value attributes for a subset; repeat pattern for richer library over time.
INSERT INTO persona_attributes (persona_id, category, attribute)
SELECT p.id, v.category, v.attribute
FROM personas p
JOIN (
    VALUES
        ('Aisha Rahman', 'value', 'transparency'),
        ('Aisha Rahman', 'preference', 'minimal onboarding'),
        ('Aisha Rahman', 'pain_point', 'confusing pricing pages'),
        ('Marcus Chen', 'value', 'reliability'),
        ('Marcus Chen', 'preference', 'annual billing option'),
        ('Marcus Chen', 'pain_point', 'hidden subscription fees'),
        ('Elena Vasquez', 'value', 'privacy'),
        ('Elena Vasquez', 'pain_point', 'long forms on mobile'),
        ('James O''Connor', 'value', 'fairness'),
        ('James O''Connor', 'pain_point', 'edu pricing that is hard to verify'),
        ('Priya Kapoor', 'value', 'performance'),
        ('Priya Kapoor', 'interest', 'developer tooling'),
        ('Tom Bradley', 'value', 'efficiency'),
        ('Tom Bradley', 'preference', 'CRM integrations'),
        ('Sofia Mendez', 'pain_point', 'inflexible subscription tiers'),
        ('David Kim', 'value', 'accuracy'),
        ('David Kim', 'trait', 'risk-aware'),
        ('Grace Thompson', 'preference', 'large text and clear buttons'),
        ('Grace Thompson', 'pain_point', 'account recovery flows'),
        ('Omar Hassan', 'interest', 'social sharing'),
        ('Omar Hassan', 'preference', 'student discounts'),
        ('Linda Nguyen', 'value', 'compliance'),
        ('Linda Nguyen', 'trait', 'process-driven'),
        ('Carlos Rivera', 'pain_point', 'apps that require constant connectivity')
) AS v(name, category, attribute) ON p.name = v.name;
