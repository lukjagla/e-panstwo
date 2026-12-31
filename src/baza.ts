import type { Env } from './typy'

const TABELE = [
	`CREATE TABLE IF NOT EXISTS stan(id TEXT PRIMARY KEY, stan TEXT NOT NULL DEFAULT 'brak', ms INTEGER, opis TEXT NOT NULL DEFAULT '', t INTEGER NOT NULL DEFAULT 0,
		porazki INTEGER NOT NULL DEFAULT 0, bylo_ok INTEGER NOT NULL DEFAULT 0, r_stan TEXT, r_opis TEXT, r_t INTEGER) WITHOUT ROWID`,
	// Historia w półgodzinnych kubełkach: 48 wierszy na usługę dziennie zamiast 1440.
	`CREATE TABLE IF NOT EXISTS kubelek(id TEXT, k INTEGER, n INTEGER, dobre INTEGER, ms_suma INTEGER, ms_n INTEGER, waga INTEGER, PRIMARY KEY(id, k)) WITHOUT ROWID`,
	`CREATE TABLE IF NOT EXISTS zdarzenie(t INTEGER, id TEXT, z TEXT, na TEXT, opis TEXT, PRIMARY KEY(t, id)) WITHOUT ROWID`,
	`CREATE TABLE IF NOT EXISTS zglosil(kto TEXT, id TEXT, t INTEGER, PRIMARY KEY(kto, id)) WITHOUT ROWID`,
	`CREATE TABLE IF NOT EXISTS zgloszenia(id TEXT, kw INTEGER, n INTEGER, PRIMARY KEY(id, kw)) WITHOUT ROWID`,
	`CREATE TABLE IF NOT EXISTS subskrypcja(id TEXT PRIMARY KEY, mail TEXT NOT NULL UNIQUE, uslugi TEXT NOT NULL, kontakt INTEGER NOT NULL DEFAULT 0, token TEXT NOT NULL UNIQUE,
		utworzono INTEGER NOT NULL, potwierdzono INTEGER, wyslano INTEGER NOT NULL DEFAULT 0)`,
	`CREATE TABLE IF NOT EXISTS wysylka(nr INTEGER PRIMARY KEY, sub TEXT NOT NULL, temat TEXT NOT NULL, tresc TEXT NOT NULL, t INTEGER NOT NULL, wzieto INTEGER NOT NULL)`,
	`CREATE TABLE IF NOT EXISTS meta(k TEXT PRIMARY KEY, v TEXT) WITHOUT ROWID`,
]

let gotowa = false
/** Tabele zakłada sam Worker, żeby wdrożenie było jedną komendą. */
export async function przygotujBaze(env: Env) {
	if (gotowa) return
	await env.DB.batch(TABELE.map((s) => env.DB.prepare(s)))
	gotowa = true
}
export const meta = (env: Env, k: string) => env.DB.prepare('SELECT v FROM meta WHERE k=?').bind(k).first<string>('v')
export const ustawMeta = (env: Env, k: string, v: string) =>
	env.DB.prepare('INSERT INTO meta VALUES(?,?) ON CONFLICT(k) DO UPDATE SET v=excluded.v').bind(k, v)
