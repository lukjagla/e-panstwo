import { CFG, type Env } from './typy'
import { przygotujBaze } from './baza'
import { doKolejki, wyslijMail } from './kolejka'

interface Sub { id: string; mail: string; uslugi: string; kontakt: number; token: string; utworzono: number; potwierdzono: number | null; wyslano: number }
const odp = (x: unknown, status = 200) => Response.json(x, { status, headers: { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' } })
const losowy = () => [...crypto.getRandomValues(new Uint8Array(32))].map((b) => b.toString(16).padStart(2, '0')).join('')
const nazwy = (ids: string[]) => CFG.uslugi.filter((u) => ids.includes(u.id)).map((u) => u.nazwa).join(', ')
const wybrane = (x: unknown) => (Array.isArray(x) ? CFG.uslugi.map((u) => u.id).filter((id) => x.includes(id)) : [])

async function zapisz(d: any, env: Env, t: number) {
	if (d.www) return odp({ ok: true })	// pole-pułapka, którego człowiek nie widzi
	const mail = String(d.mail ?? '').trim().toLowerCase(), uslugi = wybrane(d.uslugi)
	if (mail.length > 254 || !/^[^\s@,;<>"()]+@[a-z0-9-]+(\.[a-z0-9-]+)*\.[a-z]{2,}$/.test(mail)) return odp({ blad: 'Sprawdź adres e-mail.' }, 400)
	if (!uslugi.length) return odp({ blad: 'Wybierz co najmniej jedną usługę.' }, 400)
	if (env.ZAPISY !== 'otwarte' && mail !== env.MAIL_TO) return odp({ blad: 'Zapisy ruszą wkrótce.' }, 403)
	const w = await env.DB.prepare('SELECT * FROM subskrypcja WHERE mail=?').bind(mail).first<Sub>()
	// Odpowiedź jest zawsze taka sama, żeby nie dało się sprawdzić, kto jest zapisany.
	if (w && t - w.wyslano < 300) return odp({ ok: true })
	const ruch = await env.DB.prepare('SELECT count(*) n FROM subskrypcja WHERE wyslano>?').bind(t - 3600).first<number>('n')
	if ((ruch ?? 0) >= 60) return odp({ blad: 'Za dużo zapisów naraz. Spróbuj za godzinę.' }, 429)
	const token = w?.token ?? losowy(), link = `${env.APP_URL}/powiadomienia#t=${token}`
	if (w?.potwierdzono) await env.DB.prepare('UPDATE subskrypcja SET wyslano=? WHERE id=?').bind(t, w.id).run()
	else await env.DB.prepare(`INSERT INTO subskrypcja(id,mail,uslugi,kontakt,token,utworzono,wyslano) VALUES(?,?,?,?,?,?,?)
		ON CONFLICT(mail) DO UPDATE SET uslugi=excluded.uslugi, kontakt=excluded.kontakt, utworzono=excluded.utworzono, wyslano=excluded.wyslano WHERE potwierdzono IS NULL`)
		.bind(crypto.randomUUID(), mail, JSON.stringify(uslugi), d.kontakt === true ? 1 : 0, token, t, t).run()
	try {
		await wyslijMail(env, w?.potwierdzono
			? { do: mail, token, temat: 'Twoje powiadomienia o awariach', tresc: `Ten adres jest już zapisany. Wybór usług zmienisz tutaj:\n${link}` }
			: { do: mail, token, temat: 'Potwierdź powiadomienia o awariach', tresc: `Kliknij, żeby włączyć powiadomienia:\n${link}\n\nWybrane usługi: ${nazwy(uslugi)}\n\nJeśli to nie Ty, nic nie rób. Niepotwierdzony zapis usuniemy po 48 godzinach.` })
	} catch (e) {
		const kod = (e as { code?: string }).code ?? (e as Error).message
		console.error('Potwierdzenie nie wyszło:', kod)
		await env.DB.batch([
			env.DB.prepare('DELETE FROM subskrypcja WHERE mail=? AND potwierdzono IS NULL').bind(mail),
			env.DB.prepare('INSERT INTO meta VALUES(?,?) ON CONFLICT(k) DO UPDATE SET v=excluded.v').bind('mail_blad', `${new Date(t * 1000).toISOString()} zapis: ${kod}`),
		])
		return odp({ blad: 'Nie udało się wysłać maila. Sprawdź adres albo spróbuj później.' }, 502)
	}
	return odp({ ok: true })
}

/** Zapytanie ze strony oferty idzie mailem do właściciela. Poza kolejką poczty nigdzie go nie zapisujemy. */
async function kontakt(d: any, env: Env, t: number) {
	if (d.www) return odp({ ok: true })
	const pole = (x: unknown, ile: number) => String(x ?? '').replace(/[\u0000-\u0009\u000b-\u001f]/g, ' ').trim().slice(0, ile)
	const linia = (x: unknown, ile: number) => pole(x, ile).replace(/\n/g, ' ')
	const imie = linia(d.imie, 100), firma = linia(d.firma, 150), jak = linia(d.kontakt, 150), tresc = pole(d.tresc, 2000)
	if (!imie || !/@.+\.|(\d[\s()+-]*){9}/.test(jak)) return odp({ blad: 'Podaj imię oraz telefon albo e-mail.' }, 400)
	const czeka = await env.DB.prepare("SELECT count(*) n FROM wysylka WHERE temat LIKE 'Zapytanie:%'").first<number>('n')
	if ((czeka ?? 0) >= 20) return odp({ blad: 'Za dużo zapytań naraz. Napisz na lukasz@setluk.pl.' }, 429)
	await doKolejki(env, '', `Zapytanie: ${firma || imie}`, `Imię i nazwisko: ${imie}\nPrzychodnia: ${firma || 'nie podano'}\nKontakt: ${jak}\n\n${tresc || 'Bez treści'}\n\nWysłano ze strony ${env.APP_URL}/dla-przychodni`, t).run()
	return odp({ ok: true })
}

export async function zapisy(req: Request, env: Env, sciezka: string): Promise<Response> {
	const url = new URL(req.url), t = Math.floor(Date.now() / 1000)
	if (sciezka === '/api/wypisz') {	// adres z nagłówka List-Unsubscribe
		const token = url.searchParams.get('t') ?? ''
		if (req.method === 'GET') return Response.redirect(`${env.APP_URL}/powiadomienia#t=${encodeURIComponent(token)}`, 302)
		if (req.method !== 'POST') return odp({ blad: 'Zła metoda' }, 405)
		await przygotujBaze(env)
		await env.DB.prepare('DELETE FROM subskrypcja WHERE token=?').bind(token).run()
		return odp({ ok: true })
	}
	if (req.method !== 'POST') return odp({ blad: 'Zła metoda' }, 405)
	if (!(await env.LIMIT_ZAPISOW.limit({ key: req.headers.get('CF-Connecting-IP') ?? '?' })).success) return odp({ blad: 'Za dużo prób. Odczekaj minutę.' }, 429)
	let d: any
	try { const s = await req.text(); d = s.length < 12000 ? JSON.parse(s) : null } catch {}
	if (!d || typeof d !== 'object') return odp({ blad: 'Niepoprawne dane.' }, 400)
	await przygotujBaze(env)
	if (sciezka === '/api/zapis') return zapisz(d, env, t)
	if (sciezka === '/api/kontakt') return kontakt(d, env, t)

	const w = typeof d.t === 'string' && d.t.length === 64 ? await env.DB.prepare('SELECT * FROM subskrypcja WHERE token=?').bind(d.t).first<Sub>() : null
	if (!w) return odp({ blad: 'Ten link już nie działa. Zapisz się jeszcze raz.' }, 404)
	if (sciezka === '/api/zapis/usun') {
		await env.DB.prepare('DELETE FROM subskrypcja WHERE id=?').bind(w.id).run()
		return odp({ ok: true })
	}
	if (sciezka === '/api/zapis/potwierdz' && !w.potwierdzono) {
		await env.DB.batch([
			env.DB.prepare('UPDATE subskrypcja SET potwierdzono=? WHERE id=? AND potwierdzono IS NULL').bind(t, w.id),
			...(w.kontakt ? [doKolejki(env, '', 'Nowy kontakt z monitora', `${w.mail} zapisał się na powiadomienia i zgodził się na kontakt od SETLUK.\n\nWybrane usługi: ${nazwy(JSON.parse(w.uslugi))}`, t)] : []),
		])
		w.potwierdzono = t
	} else if (sciezka === '/api/zapis/zmien') {
		const uslugi = wybrane(d.uslugi)
		if (!uslugi.length) return odp({ blad: 'Wybierz co najmniej jedną usługę albo wypisz się.' }, 400)
		w.uslugi = JSON.stringify(uslugi); w.kontakt = d.kontakt === true ? 1 : 0
		await env.DB.prepare('UPDATE subskrypcja SET uslugi=?, kontakt=? WHERE id=?').bind(w.uslugi, w.kontakt, w.id).run()
	} else if (!['/api/zapis/czytaj', '/api/zapis/potwierdz'].includes(sciezka)) return odp({ blad: 'Nie ma takiego adresu' }, 404)
	return odp({ ok: true, mail: w.mail, uslugi: JSON.parse(w.uslugi), kontakt: !!w.kontakt, potwierdzono: !!w.potwierdzono })
}
