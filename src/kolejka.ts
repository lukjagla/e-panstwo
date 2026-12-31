import type { Env } from './typy'

export interface Mail { do: string; temat: string; tresc: string; token?: string }

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;')

/** Wspólny wygląd maili. Z tokenem dokłada wypis: w treści i w nagłówku (przycisk w Gmailu i Outlooku). */
export async function wyslijMail(env: Env, m: Mail) {
	const zarzadzaj = m.token && `${env.APP_URL}/powiadomienia#t=${m.token}`
	const stopka = zarzadzaj ? `Zmień wybór albo wypisz się: ${zarzadzaj}\nWysyła SETLUK, bo ten adres zapisano na powiadomienia o awariach.` : ''
	const html = (s: string) => esc(s).replace(/https:\/\/[^\s]+/g, (u) => `<a href="${u}">${u}</a>`)
	await (m.token ? env.EMAIL_KLIENCI : env.EMAIL).send({
		to: m.do, from: { name: 'e-Państwo na żywo', email: env.MAIL_FROM }, replyTo: env.MAIL_FROM, subject: m.temat,
		text: [m.tresc, stopka].filter(Boolean).join('\n\n--\n'),
		html: `<div style="font-family:Arial,sans-serif;font-size:15px;line-height:1.5;white-space:pre-line">${html(m.tresc)}</div>${stopka ? `<p style="font-family:Arial,sans-serif;font-size:13px;color:#666;white-space:pre-line">${html(stopka)}</p>` : ''}`,
		...(m.token ? { headers: { 'List-Unsubscribe': `<${env.APP_URL}/api/wypisz?t=${m.token}>`, 'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click' } } : {}),
	})
}

/** sub '' oznacza właściciela monitora (MAIL_TO). */
export const doKolejki = (env: Env, sub: string, temat: string, tresc: string, t: number) =>
	env.DB.prepare('INSERT INTO wysylka(sub,temat,tresc,t,wzieto) VALUES(?,?,?,?,0)').bind(sub, temat, tresc, t)

const NA_ZAWSZE = ['E_RECIPIENT_SUPPRESSED', 'E_VALIDATION_ERROR', 'E_RECIPIENT_PLAN_RESTRICTED', 'E_RECIPIENT_NOT_ALLOWED']
const POCZEKAJ = ['E_RATE_LIMIT_EXCEEDED', 'E_DAILY_LIMIT_EXCEEDED']

/** Wysyła do 40 maili na minutę. Pozycję najpierw zajmuje, żeby dwa przebiegi nie wysłały jej dwa razy. */
export async function oproznijKolejke(env: Env, t: number) {
	const { results } = await env.DB.prepare(`UPDATE wysylka SET wzieto=?1 WHERE nr IN (SELECT nr FROM wysylka WHERE wzieto<?1-120 ORDER BY nr LIMIT 40) RETURNING nr, sub, temat, tresc, t`)
		.bind(t).all<{ nr: number; sub: string; temat: string; tresc: string; t: number }>()
	if (!results.length) return
	const ids = [...new Set(results.map((r) => r.sub).filter(Boolean))]
	const osoby = new Map((ids.length ? (await env.DB.prepare(`SELECT id, mail, token FROM subskrypcja WHERE id IN (${ids.map(() => '?').join()})`).bind(...ids).all<{ id: string; mail: string; token: string }>()).results : []).map((o) => [o.id, o]))
	const gotowe: number[] = [], martwe: string[] = []
	let stop = false, blad = ''
	for (let i = 0; i < results.length && !stop; i += 4) await Promise.all(results.slice(i, i + 4).map(async (r) => {
		const o = osoby.get(r.sub)
		if ((r.sub && !o) || (t - r.t > 3 * 3600 && !r.temat.startsWith('Zapytanie:'))) return void gotowe.push(r.nr)	// wypisał się albo wiadomość jest już nieaktualna
		try {
			await wyslijMail(env, { do: o?.mail ?? env.MAIL_TO, temat: r.temat, tresc: r.tresc, token: o?.token })
			gotowe.push(r.nr)
		} catch (e) {
			const kod = (e as { code?: string }).code ?? ''
			blad = `${kod} ${(e as Error).message}`.trim()
			console.error('Mail nie wyszedł:', blad)
			if (r.sub && NA_ZAWSZE.includes(kod)) gotowe.push(r.nr)
			if (r.sub && kod === 'E_RECIPIENT_SUPPRESSED') martwe.push(r.sub)
			if (POCZEKAJ.includes(kod)) stop = true
		}
	}))
	const zap = [
		...(gotowe.length ? [env.DB.prepare(`DELETE FROM wysylka WHERE nr IN (${gotowe.join()})`)] : []),
		...martwe.map((id) => env.DB.prepare('DELETE FROM subskrypcja WHERE id=?').bind(id)),
		...(blad ? [env.DB.prepare('INSERT INTO meta VALUES(?,?) ON CONFLICT(k) DO UPDATE SET v=excluded.v').bind('mail_blad', `${new Date(t * 1000).toISOString()} ${blad}`)] : []),
	]
	if (zap.length) await env.DB.batch(zap)
}
