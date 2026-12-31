import dane from './uslugi.json'

export type Stan = 'ok' | 'wolno' | 'awaria' | 'przerwa' | 'brak'
export interface Usluga {
	id: string; nazwa: string; grupa: string; typ: 'http' | 'api' | 'tls' | 'latarnia'; url: string
	zalezy_od: string[]; rada: string; laczy?: string[]; x?: number; y?: number
	tekst?: string; metoda?: string; zawodne?: boolean; pole?: string
}
export interface Krok { usluga: string; otworz?: string; kliknij?: string; host?: string; czekaj: string }
export interface Cfg {
	tytul: string; interwal_s: number; timeout_s: number; wolno_ms: number; proby_do_awarii: number; proby_bez_odpowiedzi: number
	prog_zgloszen: number; kontrola_lacza: string[]; latarnia: string; robot_wazny_s: number; robot_awaria_wazna_s: number
	sciezki: { nazwa: string; kroki: Krok[] }[]; uslugi: Usluga[]
}
export const CFG = dane as unknown as Cfg

export interface Env {
	DB: D1Database
	PRZEGLADARKA: Fetcher
	LIMIT_ZGLOSZEN: RateLimit
	SELF: Fetcher
	ROBOT_CO_MIN: string
	WEBHOOK_URL?: string
}
export interface Wiersz {
	id: string; stan: Stan; ms: number | null; opis: string; t: number; porazki: number; bylo_ok: number
	r_stan: Stan | null; r_opis: string | null; r_t: number | null
}
