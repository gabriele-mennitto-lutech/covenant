import { routes } from './app.routes';
import { authGuard } from './auth.guard';

/**
 * Fissa la tabella delle route: l'insieme delle pagine raggiungibili e il fatto che
 * ogni pagina applicativa sia protetta dal guard di autenticazione.
 */
describe('app.routes', () => {
  const PROTECTED_PATHS = [
    'dashboard', 'services', 'sites', 'hosts', 'fixes', 'mailing', 'settings', 'cve-analysis',
    'machine/by-name', 'machine/:id'
  ];

  it('espone esattamente le pagine previste piu login e i redirect', () => {
    const paths = routes.map(r => r.path);
    expect(paths).toEqual(['login', '', ...PROTECTED_PATHS, '**']);
  });

  it('protegge con authGuard ogni route che carica un componente, tranne login', () => {
    for (const route of routes) {
      if (!route.component) continue;
      if (route.path === 'login') {
        expect(route.canActivate).toBeUndefined();
        continue;
      }
      expect(route.canActivate).withContext(route.path ?? "(senza path)").toEqual([authGuard]);
    }
  });

  it('reindirizza la radice e i percorsi sconosciuti alla dashboard', () => {
    expect(routes.find(r => r.path === '')?.redirectTo).toBe('dashboard');
    expect(routes.find(r => r.path === '**')?.redirectTo).toBe('dashboard');
  });
});
