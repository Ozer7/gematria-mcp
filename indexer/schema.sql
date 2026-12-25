-- Load with:  psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -v dir=<output dir> -f schema.sql  (see load.sh)
DROP TABLE IF EXISTS occurrences, texts, verses;
CREATE TABLE verses (
  id int PRIMARY KEY, book_order smallint NOT NULL, book text NOT NULL, book_he text NOT NULL,
  section text NOT NULL, chapter smallint NOT NULL, verse smallint NOT NULL,
  text text NOT NULL, text_nikud text NOT NULL, gematria int NOT NULL, words smallint NOT NULL,
  first_letter text NOT NULL, last_letter text NOT NULL,
  initials text NOT NULL, finals text NOT NULL, translation text, parsha text);
CREATE TABLE occurrences (
  verse_id int NOT NULL, text_id int NOT NULL, is_verse boolean NOT NULL,
  words smallint NOT NULL, position smallint NOT NULL, text text NOT NULL, gematria int NOT NULL);
CREATE TABLE texts (
  id int PRIMARY KEY, text text NOT NULL, words smallint NOT NULL, is_verse boolean NOT NULL,
  occurrences int NOT NULL, first_verse_id int NOT NULL, first_position smallint NOT NULL,
  is_natural boolean NOT NULL, -- in at least half its places, the te'amim do not tie its last word to the next
 
  standard int NOT NULL, gadol int NOT NULL, katan int NOT NULL, siduri int NOT NULL, atbash int NOT NULL);
