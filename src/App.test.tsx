// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import App from './App';
import { PrefsProvider } from './prefs';

// jsdom n'implémente pas scrollIntoView
Element.prototype.scrollIntoView = function () {};

const renderApp = () => render(<PrefsProvider><App /></PrefsProvider>);
const rows = (c: HTMLElement) => Array.from(c.querySelectorAll('.row:not(.head)'));

afterEach(() => { cleanup(); localStorage.clear(); });

describe('App', () => {
  it('démarre en anglais et en mode sombre, puis bascule en français et en clair', () => {
    renderApp();
    expect(screen.getByText(/finally readable/)).toBeTruthy();
    expect(document.documentElement.dataset.theme).toBe('dark');
    fireEvent.click(screen.getByRole('button', { name: 'Français' }));
    expect(screen.getByText(/enfin lisibles/)).toBeTruthy();
    expect(document.documentElement.lang).toBe('fr');
    fireEvent.click(screen.getByRole('button', { name: 'Passer en mode clair' }));
    expect(document.documentElement.dataset.theme).toBe('light');
  });

  it('ouvre un exemple, filtre par niveau, regroupe, affiche le détail et le contexte', async () => {
    const { container } = renderApp();
    fireEvent.click(screen.getByRole('button', { name: /Application log/ }));
    await waitFor(() => expect(rows(container).length).toBeGreaterThan(100));
    expect(screen.getByText('sample-text.log')).toBeTruthy();
    expect(container.querySelectorAll('.bucket').length).toBe(80);

    // Puces : le premier clic n'affiche que ce niveau, le second l'ajoute, re-cliquer le retire
    const chip = (name: RegExp) => screen.getAllByRole('button').find((b) => b.classList.contains('chip') && name.test(b.textContent || ''))!;
    fireEvent.click(chip(/^Error/));
    expect(rows(container).every((r) => r.classList.contains('r-error'))).toBe(true);
    expect(chip(/^Error/).getAttribute('aria-pressed')).toBe('true');
    expect(chip(/^Warning/).getAttribute('aria-pressed')).toBe('false');
    fireEvent.click(chip(/^Warning/));
    expect(rows(container).every((r) => r.classList.contains('r-error') || r.classList.contains('r-warn'))).toBe(true);
    expect(rows(container).some((r) => r.classList.contains('r-warn'))).toBe(true);
    fireEvent.click(chip(/^Warning/));
    fireEvent.click(chip(/^Error/));
    expect(rows(container).some((r) => r.classList.contains('r-info'))).toBe(true); // plus rien de sélectionné → tout

    fireEvent.click(screen.getByTitle('Show errors only'));
    fireEvent.click(screen.getByRole('button', { name: 'Group repeated messages' }));
    expect(container.querySelector('.gcount')).toBeTruthy();

    // Détail, diagnostic et contexte
    fireEvent.click(container.querySelector('.row.r-error')!);
    expect(container.querySelector('.side')).toBeTruthy();
    const fold = container.querySelector('.diag-fold') as HTMLDetailsElement;
    expect(fold.open).toBe(false); // replié par défaut
    fireEvent.click(fold.querySelector('summary')!);
    expect(fold.open).toBe(true);
    expect(screen.getAllByText('What to check').length).toBeGreaterThan(0);
    fireEvent.click(screen.getByRole('button', { name: /Show context/ }));
    expect(screen.getByText(/neighbouring entries/)).toBeTruthy();
    expect(container.querySelector('.row.dim')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Back to results' }));
    fireEvent.change(screen.getByLabelText('Search the logs'), { target: { value: 'postgres' } });
    await waitFor(() => expect(container.querySelector('.hit')).toBeTruthy());

    fireEvent.click(screen.getByRole('button', { name: 'Close sample-text.log' }));
    expect(screen.getByText(/finally readable/)).toBeTruthy();
  });

  it('ouvre la vue Diagnostic et filtre sur un problème', async () => {
    const { container } = renderApp();
    fireEvent.click(screen.getByRole('button', { name: /Syslog/ }));
    await waitFor(() => expect(rows(container).length).toBeGreaterThan(100));
    fireEvent.click(screen.getByTitle('Detected issues and suggested fixes'));
    const issue = await screen.findByRole('button', { name: /SSH login attempts failing/ });
    fireEvent.click(issue);
    expect(screen.getByRole('button', { name: /Copy report/ })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Show entries' }));
    await waitFor(() => expect(rows(container).every((r) => /sshd/.test(r.textContent || ''))).toBe(true));
    expect(screen.getByRole('button', { name: 'Remove the issue filter' })).toBeTruthy();

    // Statistiques : cliquer une source filtre dessus
    fireEvent.click(screen.getByRole('button', { name: 'Remove the issue filter' }));
    fireEvent.click(screen.getByRole('button', { name: 'Statistics' }));
    const bar = Array.from(container.querySelectorAll('.bar')).find((b) => /^CRON/.test(b.textContent || ''))!;
    fireEvent.click(bar);
    await waitFor(() => expect(rows(container).every((r) => /CRON/.test(r.textContent || ''))).toBe(true));
    expect((screen.getByLabelText('Search the logs') as HTMLInputElement).value).toBe('source:="CRON"');
  });

  it('change l’affichage des logs depuis le menu Display', async () => {
    const { container } = renderApp();
    fireEvent.click(screen.getByRole('button', { name: /Nginx access/ }));
    await waitFor(() => expect(rows(container).length).toBeGreaterThan(100));
    fireEvent.click(screen.getByRole('button', { name: 'Display settings' }));
    fireEvent.click(screen.getByRole('button', { name: 'Spacious' }));
    fireEvent.click(screen.getByRole('button', { name: 'Large' }));
    expect(document.documentElement.style.getPropertyValue('--row-pad')).toBe('11px');
    expect(document.documentElement.style.getPropertyValue('--log-size')).toBe('15px');
    fireEvent.click(screen.getByLabelText('Line numbers'));
    expect(container.querySelector('.list.nolines')).toBeTruthy();
  });

  it('ouvre plusieurs fichiers en onglets et garde l’état de chacun', async () => {
    const { container } = renderApp();
    const visibleRows = () => rows(container).filter((r) => !r.closest('.tabpane[hidden]'));
    const file = (name: string, text: string) => new File([text], name, { type: 'text/plain' });
    const input = container.querySelector('input[type=file]') as HTMLInputElement;
    fireEvent.change(input, { target: { files: [
      file('a.log', '2026-11-27 10:00:00 ERROR boom\n2026-11-27 10:00:01 INFO ok'),
      file('b.log', '2026-11-27 11:00:00 WARN slow\n2026-11-27 11:00:01 INFO ok\n2026-11-27 11:00:02 INFO ok'),
    ] } });
    // Deux fichiers + l'onglet « Tous les fichiers »
    await waitFor(() => expect(screen.getAllByRole('tab')).toHaveLength(3));
    expect(screen.getByRole('tab', { selected: true }).textContent).toMatch(/b\.log/);
    expect(visibleRows()).toHaveLength(3);

    // Filtre dans b.log, passage à a.log puis retour : le filtre de b.log est conservé
    const chip = (name: RegExp) => Array.from(container.querySelectorAll('.tabpane:not([hidden]) .chip')).find((b) => name.test(b.textContent || ''))!;
    fireEvent.click(chip(/^Warning/));
    expect(visibleRows()).toHaveLength(1);
    fireEvent.click(screen.getByRole('tab', { name: /a\.log/ }));
    expect(visibleRows()).toHaveLength(2);
    fireEvent.click(screen.getByRole('tab', { name: /b\.log/ }));
    expect(visibleRows()).toHaveLength(1);

    // Vue fusionnée : les 5 entrées triées par heure, avec leur fichier d'origine
    fireEvent.click(screen.getByRole('tab', { name: /All files/ }));
    expect(visibleRows()).toHaveLength(5);
    expect(visibleRows().map((r) => r.querySelector('.c-f')!.textContent)).toEqual(['a.log', 'a.log', 'b.log', 'b.log', 'b.log']);
    fireEvent.change(container.querySelector('.tabpane:not([hidden]) input[type=text]') as HTMLInputElement, { target: { value: 'file:b.log -slow' } });
    await waitFor(() => expect(visibleRows()).toHaveLength(2));
    fireEvent.click(screen.getByRole('tab', { name: /b\.log/ }));
    expect(visibleRows()).toHaveLength(1);

    // Chaque onglet a ses propres identifiants : suggestions de source et navigation clavier indépendantes
    const ids = Array.from(container.querySelectorAll('[id]')).map((el) => el.id);
    expect(new Set(ids).size).toBe(ids.length);
    fireEvent.keyDown(window, { key: 'ArrowDown' });
    expect(container.querySelector('.tabpane:not([hidden]) .row.sel')).toBeTruthy();
    expect(container.querySelector('.tabpane[hidden] .row.sel')).toBeNull();
    expect(document.activeElement?.closest('.tabpane')?.hasAttribute('hidden')).toBe(false);
    fireEvent.keyDown(window, { key: 'Escape' });

    // Fermer l'onglet actif bascule sur le voisin ; fermer le dernier revient à l'accueil
    fireEvent.click(screen.getByRole('button', { name: 'Close b.log' }));
    expect(screen.getAllByRole('tab')).toHaveLength(1);
    expect(visibleRows()).toHaveLength(2);
    fireEvent.click(screen.getByRole('button', { name: 'Close a.log' }));
    expect(screen.getByText(/finally readable/)).toBeTruthy();
  });

  it('affiche toutes les erreurs de chargement et trouve un message Windows traduit', async () => {
    const { container } = renderApp();
    const input = container.querySelector('input[type=file]') as HTMLInputElement;
    fireEvent.change(input, { target: { files: [new File([''], 'vide-1.log'), new File(['  \n'], 'vide-2.log')] } });
    const alert = await screen.findByRole('alert');
    await waitFor(() => expect(alert.textContent).toMatch(/vide-1\.log[\s\S]*vide-2\.log/));

    const xml = '<Events><Event xmlns="http://schemas.microsoft.com/win/2004/08/events/event"><System><Provider Name="Service Control Manager"/><EventID>7031</EventID><Level>2</Level><TimeCreated SystemTime="2026-05-21T09:32:26.718Z"/></System><EventData><Data Name="param1">Agent One</Data><Data Name="param2">1</Data><Data Name="param3">60000</Data></EventData></Event></Events>';
    fireEvent.click(screen.getByRole('button', { name: 'Français' }));
    fireEvent.change(container.querySelector('input[type=file]') as HTMLInputElement, { target: { files: [new File([xml], 'sys.xml')] } });
    await waitFor(() => expect(rows(container)).toHaveLength(1));
    expect(rows(container)[0].textContent).toMatch(/Le service Agent One s’est arrêté de façon inattendue/);
    fireEvent.change(screen.getByLabelText('Rechercher dans les logs'), { target: { value: 'façon inattendue' } });
    await waitFor(() => expect(container.querySelector('.hit')).toBeTruthy());
    expect(rows(container)).toHaveLength(1);
  });

  it('exclut une source, épingle une entrée et affiche les écarts en UTC', async () => {
    const { container } = renderApp();
    const file = new File([[
      '2026-11-27T10:00:00Z ERROR [db] boom',
      '2026-11-27T10:00:05Z INFO [api] ok',
      '2026-11-27T10:05:00Z WARN [api] slow',
    ].join('\n')], 'x.log');
    fireEvent.change(container.querySelector('input[type=file]') as HTMLInputElement, { target: { files: [file] } });
    await waitFor(() => expect(rows(container)).toHaveLength(3));

    // Épingler avec « b » puis ne garder que les épinglés
    fireEvent.click(rows(container)[2]);
    fireEvent.keyDown(window, { key: 'b' });
    expect(container.querySelector('.pin-mark')).toBeTruthy();
    fireEvent.click(screen.getByTitle('Show pinned entries only'));
    expect(rows(container)).toHaveLength(1);
    fireEvent.click(screen.getByTitle('Show pinned entries only'));

    // Exclure la source de l'entrée sélectionnée
    fireEvent.click(screen.getByRole('button', { name: 'Exclude this source' }));
    await waitFor(() => expect(rows(container)).toHaveLength(1));
    expect((screen.getByLabelText('Search the logs') as HTMLInputElement).value).toBe('-source:"api"');
    fireEvent.click(screen.getByRole('button', { name: 'Clear search' }));
    await waitFor(() => expect(rows(container)).toHaveLength(3));

    // UTC + colonne d'écart
    fireEvent.click(screen.getByRole('button', { name: 'Display settings' }));
    fireEvent.click(screen.getByRole('button', { name: 'UTC' }));
    fireEvent.click(screen.getByLabelText('Gap since the previous line'));
    expect(rows(container)[0].querySelector('.c-t')!.textContent).toBe('10:00:00.000');
    expect(Array.from(container.querySelectorAll('.row:not(.head) .c-d')).map((c) => c.textContent)).toEqual(['', '+5.0 s', '+4 min 55 s']);

    // Aller à une heure
    fireEvent.change(screen.getByLabelText('Go to time'), { target: { value: '10:04:00' } });
    expect(container.querySelector('.row.sel')!.textContent).toMatch(/slow/);
  });

  it('lit l’exemple Windows et le texte collé', async () => {
    const { container } = renderApp();
    fireEvent.click(screen.getByRole('button', { name: /Windows log/ }));
    await waitFor(() => expect(screen.getByRole('tab', { selected: true }).textContent).toMatch(/Windows CSV export/));
    fireEvent.click(screen.getByRole('button', { name: 'Close sample-windows.csv' }));

    fireEvent.click(screen.getByRole('button', { name: /Paste text/ }));
    fireEvent.change(screen.getByLabelText('Log lines to analyse'), { target: { value: '2026-11-27 10:12:03 ERROR [db] Connection refused\n2026-11-27 10:12:05 INFO back' } });
    fireEvent.click(screen.getByRole('button', { name: 'Analyse' }));
    await waitFor(() => expect(rows(container).length).toBe(2));
  });
});
