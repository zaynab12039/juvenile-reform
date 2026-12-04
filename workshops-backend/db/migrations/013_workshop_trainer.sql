-- Links each workshop to the trainer's staff account (workshops.trainer stays as the displayed name).
-- A trainer records attendance and skills only in their own workshops.
ALTER TABLE workshops ADD COLUMN IF NOT EXISTS trainer_id INTEGER REFERENCES users(id) ON DELETE SET NULL;

UPDATE workshops w SET trainer_id = u.id
FROM users u
WHERE w.trainer_id IS NULL AND u.role = 'TRAINER' AND u.name = w.trainer;
