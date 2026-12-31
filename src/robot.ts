import type { Browser } from '@cloudflare/playwright'
import type { Cfg, Stan } from './typy'

type Wyniki = Record<string, [Stan, string]>

/** Idzie ścieżką logowania do formularza lub kodu QR. Nigdy nie wpisuje loginu ani hasła. */
export async function przejdz(b: Browser, sciezka: Cfg['sciezki'][number], ms = 15000): Promise<Wyniki> {
	const wynik: Wyniki = {}
	let poprzednia: string | undefined
	const kontekst = await b.newContext({ locale: 'pl-PL' })
	try {
		const s = await kontekst.newPage()
		s.setDefaultTimeout(ms)
		for (const k of sciezka.kroki) {
			try {
				if (k.otworz) {
					const odp = await s.goto(k.otworz, { waitUntil: 'domcontentloaded' })
					if (odp && [401, 403, 429].includes(odp.status())) {
						wynik[k.usluga] = ['brak', `Serwer odrzuca robota, HTTP ${odp.status()}`]
						return wynik
					}
				} else await s.locator('button, a, [role=button]').filter({ hasText: k.kliknij }).filter({ visible: true }).first().click()
				// Najpierw adres: strony przejściowe potrafią pokazać ten sam tekst.
				if (k.host) await s.waitForURL((u) => u.hostname === k.host, { waitUntil: 'commit' })
				await s.getByText(k.czekaj).filter({ visible: true }).first().waitFor()
				wynik[k.usluga] = ['ok', `Droga logowania działa. Doszliśmy do ekranu „${k.czekaj}”.`]
				poprzednia = k.usluga
			} catch {
				const url = s.url()
				console.log('Robot utknął', k.usluga, new URL(url).hostname, await s.title().catch(() => ''))
				if (k.otworz || !k.host || url.startsWith('chrome-error:') || new URL(url).hostname === k.host) wynik[k.usluga] = ['awaria', `Nie pojawia się ekran „${k.czekaj}”.`]
				else wynik[poprzednia ?? k.usluga] = ['awaria', `Przycisk logowania nie prowadzi do ${k.host}.`]
				return wynik	// za błędem idzie jeden winny, dalszych kroków nie oceniamy
			}
		}
	} finally {
		await kontekst.close().catch(() => {})
	}
	return wynik
}

/** Skąd naprawdę wychodzi ruch przeglądarki. null: przeglądarka nie ma łącza i jej wyniki nic nie znaczą. */
async function wezelPrzegladarki(b: Browser): Promise<string | null> {
	const s = await b.newPage()
	try {
		await s.goto('https://www.cloudflare.com/cdn-cgi/trace', { timeout: 10000 })
		return /colo=(\w+)/.exec((await s.textContent('body')) ?? '')?.[1] ?? '?'
	} catch { return null } finally { await s.close().catch(() => {}) }
}

/** Trzy ścieżki naraz, nieudaną powtarza raz. Gdy ścieżki się różnią, liczy się gorszy wynik. */
export async function przejdzWszystkie(b: Browser, sciezki: Cfg['sciezki'], ms?: number) {
	const waga: Record<string, number> = { brak: 0, ok: 1, awaria: 2 }, razem: Wyniki = {}
	const kolejka = [...sciezki]
	await Promise.all([0, 1, 2].map(async () => {
		for (let sc; (sc = kolejka.shift());) {
			let w = await przejdz(b, sc, ms)
			if (Object.values(w).some(([s]) => s === 'awaria')) w = await przejdz(b, sc, ms)
			for (const [id, x] of Object.entries(w)) if (!razem[id] || waga[x[0]] > waga[razem[id][0]]) razem[id] = x
		}
	}))
	return razem
}

export async function przebieg(b: Browser, sciezki: Cfg['sciezki']) {
	const wezel = await wezelPrzegladarki(b)
	return { wezel, wyniki: wezel ? await przejdzWszystkie(b, sciezki) : {} }
}

/** Ile utknięć z rzędu -> stan. Jedno pomijamy, dwa to podejrzenie, trzy to awaria.
 * Droga, która jeszcze nigdy się nie udała, świadczy o błędzie w ustawieniach, nie o awarii. */
export function ocenRobota(wyniki: Wyniki, zle: Record<string, number>, znane: string[]) {
	const po: Record<string, number> = {}, zapisz: Wyniki = {}
	for (const [id, [s, opis]] of Object.entries(wyniki)) {
		if (s === 'awaria' && !znane.includes(id)) continue
		if (s !== 'awaria') { zapisz[id] = [s, opis]; continue }
		po[id] = (zle[id] ?? 0) + 1
		if (po[id] >= 2) zapisz[id] = [po[id] >= 3 ? 'awaria' : 'wolno', opis]
	}
	return { po, zapisz }
}
