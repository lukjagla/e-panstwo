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
				await s.getByText(k.czekaj).filter({ visible: true }).first().waitFor()
				if (k.host && new URL(s.url()).hostname !== k.host) throw new Error('zły adres')
				wynik[k.usluga] = ['ok', `Robot doszedł do miejsca: ${k.czekaj}`]
				poprzednia = k.usluga
			} catch {
				const url = s.url()
				if (k.otworz || !k.host || url.startsWith('chrome-error:') || new URL(url).hostname === k.host) wynik[k.usluga] = ['awaria', `Strona nie pokazuje: ${k.czekaj}`]
				else wynik[poprzednia ?? k.usluga] = ['awaria', `Nie da się przejść dalej do ${k.host}`]
				return wynik	// za błędem idzie jeden winny, dalszych kroków nie oceniamy
			}
		}
	} finally {
		await kontekst.close().catch(() => {})
	}
	return wynik
}

/** Nieudaną ścieżkę powtarza raz. Gdy ścieżki się różnią, liczy się gorszy wynik. */
export async function przejdzWszystkie(b: Browser, sciezki: Cfg['sciezki'], ms?: number) {
	const waga: Record<string, number> = { brak: 0, ok: 1, awaria: 2 }, razem: Wyniki = {}
	for (const sc of sciezki) {
		let w = await przejdz(b, sc, ms)
		if (Object.values(w).some(([s]) => s === 'awaria')) w = await przejdz(b, sc, ms)
		for (const [id, x] of Object.entries(w)) if (!razem[id] || waga[x[0]] > waga[razem[id][0]]) razem[id] = x
	}
	return razem
}
