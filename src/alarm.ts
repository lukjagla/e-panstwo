import { CFG, type Env, type Stan, type Usluga } from './typy'
import { meta, ustawMeta } from './baza'
import { doKolejki, oproznijKolejke } from './kolejka'

export interface Teraz { stan: Stan; opis: string }
/** Awarie, o których już napisaliśmy: id usługi -> kiedy się zaczęły. */
export type Alarmy = Record<string, number>

const godz = (t: number) => new Date(t * 1000).toLocaleString('pl-PL', { timeZone: 'Europe/Warsaw', day: 'numeric', month: 'numeric', hour: '2-digit', minute: '2-digit' })
const ileTrwalo = (s: number) => { const m = Math.max(1, Math.round(s / 60)); return m < 60 ? `${m} min` : `${Math.floor(m / 60)} godz. ${m % 60} min` }
const lista = (n: string[]) => (n.length < 2 ? n.join('') : `${n.slice(0, -1).join(', ')} i ${n.at(-1)}`)

/** Porównuje obecny stan z tym, co już wysłaliśmy. Nic nowego: null. */
export function ulozWiadomosc(uslugi: Usluga[], teraz: Record<string, Teraz>, alarmy: Alarmy, t: number) {
	const nowe = uslugi.filter((u) => teraz[u.id]?.stan === 'awaria' && !(u.id in alarmy))
	// Koniec dopiero przy pewnym "ok": "wolno" i "brak danych" w trakcie awarii o niczym nie świadczą.
	const konce = uslugi.filter((u) => u.id in alarmy && teraz[u.id]?.stan === 'ok')
	if (!nowe.length && !konce.length) return null
	const po: Alarmy = { ...alarmy }
	const czesci: string[] = []
	for (const u of nowe) {
		po[u.id] = t
		const skutki = uslugi.filter((x) => x.zalezy_od.includes(u.id)).map((x) => x.nazwa)
		czesci.push([`NIE DZIAŁA: ${u.nazwa}`, `Wykryto: ${godz(t)}`, `Powód: ${teraz[u.id].opis}`, ...(skutki.length ? [`Logowanie może zawodzić w: ${lista(skutki)}`] : []), `Co zrobić: ${u.rada}`].join('\n'))
	}
	for (const u of konce) {
		czesci.push(`ZNÓW DZIAŁA: ${u.nazwa}\nKoniec: ${godz(t)}, awaria trwała około ${ileTrwalo(t - alarmy[u.id])}`)
		delete po[u.id]
	}
	const temat = [nowe.length ? `Nie działa: ${lista(nowe.map((u) => u.nazwa))}` : '', konce.length ? `Znów działa: ${lista(konce.map((u) => u.nazwa))}` : ''].filter(Boolean).join('. ')
	return { temat, tresc: czesci.join('\n\n'), po }
}

/** Porównuje stan z wysłanymi alarmami i wkłada maile do kolejki: właścicielowi wszystko, zapisanym ich usługi. */
export async function powiadom(env: Env, teraz: Record<string, Teraz>, t: number) {
	const alarmy: Alarmy = JSON.parse((await meta(env, 'alarmy')) ?? '{}')
	const w = ulozWiadomosc(CFG.uslugi, teraz, alarmy, t)
	if (w) {
		const { results } = await env.DB.prepare('SELECT id, uslugi, potwierdzono FROM subskrypcja WHERE potwierdzono IS NOT NULL').all<{ id: string; uslugi: string; potwierdzono: number }>()
		const maile = [doKolejki(env, '', w.temat, `${w.tresc}\n\n${env.APP_URL}`, t)]
		for (const o of results) {
			const moje: string[] = JSON.parse(o.uslugi)
			// O końcu awarii piszemy tylko temu, kto dostał wiadomość o jej początku.
			const lista = CFG.uslugi.filter((u) => moje.includes(u.id) && !(alarmy[u.id] < o.potwierdzono))
			const m = ulozWiadomosc(lista, teraz, alarmy, t)
			if (m) maile.push(doKolejki(env, o.id, m.temat, `${m.tresc}\n\n${env.APP_URL}`, t))
		}
		// Najpierw maile, na końcu alarmy: przerwany zapis powtórzy się za minutę, zamiast zgubić wiadomość.
		for (let i = 0; i < maile.length; i += 90) await env.DB.batch(maile.slice(i, i + 90))
		await ustawMeta(env, 'alarmy', JSON.stringify(w.po)).run()
		if (env.WEBHOOK_URL) try {
			await (await fetch(env.WEBHOOK_URL, { method: 'POST', headers: { 'Content-Type': 'application/json' }, signal: AbortSignal.timeout(10000), body: JSON.stringify({ temat: w.temat, text: `${w.temat}\n\n${w.tresc}` }) })).body?.cancel()
		} catch (e) { console.error('Webhook nie zadziałał', (e as Error).message) }
	}
	await oproznijKolejke(env, t)
}
