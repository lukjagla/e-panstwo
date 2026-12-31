import dane from './uslugi.json'

export type Stan = 'ok' | 'wolno' | 'awaria' | 'przerwa' | 'brak'
export interface Usluga {
	id: string; nazwa: string; grupa: string; typ: 'http' | 'api' | 'tls' | 'latarnia' | 'operator' | 'wiele'; url: string
	zalezy_od: string[]; rada: string; laczy?: string[]; x?: number; y?: number
	tekst?: string; metoda?: string; /** Ścieżka do wartości, która musi być w odpowiedzi API. */ pole?: string
	/** Własny próg "wolno", gdy usługa z natury odpowiada wolniej. */ wolno_ms?: number
	/** Adres dla człowieka, gdy mierzymy API. */ strona?: string
	/** Kody HTTP, którymi zdrowe API odpowiada komuś bez klucza. */ kody?: number[]
	/** typ 'operator': oficjalne strony stanu (Statuspage) i ich składniki. */ zrodla?: { nazwa: string; url: string; skladniki: string[] }[]
	/** typ 'wiele': kilka niezależnych serwerów tej samej usługi. */ adresy?: [nazwa: string, url: string][]
}
/** Stan podaje operator, więc nie liczymy prób i nie szukamy winy w naszym łączu. */
export const zKomunikatu = (u: Usluga) => u.typ === 'latarnia' || u.typ === 'operator'
export interface Krok { usluga: string; otworz?: string; kliknij?: string; host?: string; czekaj: string }
export interface Cfg {
	tytul: string; interwal_s: number; timeout_s: number; wolno_ms: number; proby_do_awarii: number; proby_bez_odpowiedzi: number
	prog_zgloszen: number; kontrola_lacza: string[]; latarnia: string; robot_wazny_s: number; robot_awaria_wazna_s: number
	sciezki: { nazwa: string; kroki: Krok[] }[]; uslugi: Usluga[]
}
export const CFG = dane as unknown as Cfg

interface Poczta { send(m: { to: string; from: { name: string; email: string }; replyTo: string; subject: string; text: string; html: string; headers?: Record<string, string> }): Promise<unknown> }
export interface Env {
	DB: D1Database
	PRZEGLADARKA: Fetcher
	LIMIT_ZGLOSZEN: RateLimit
	SELF: Fetcher
	EMAIL: Poczta
	EMAIL_KLIENCI: Poczta
	LIMIT_ZAPISOW: RateLimit
	/** 'otwarte' wpuszcza wszystkich, każda inna wartość tylko MAIL_TO. */
	ZAPISY: string
	APP_URL: string
	MAIL_FROM: string
	MAIL_TO: string
	ROBOT_CO_MIN: string
	WEBHOOK_URL?: string
}
export interface Wiersz {
	id: string; stan: Stan; ms: number | null; opis: string; t: number; porazki: number; bylo_ok: number
	r_stan: Stan | null; r_opis: string | null; r_t: number | null
}
