// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import App from './App';

// jsdom n'implémente pas scrollIntoView
Element.prototype.scrollIntoView = function () {};

afterEach(cleanup);

describe('App', () => {
  it('ouvre un exemple, filtre, sélectionne une entrée et affiche le contexte', async () => {
    const { container } = render(<App />);
    expect(screen.getByText(/enfin lisibles/)).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: /Log applicatif/ }));
    await waitFor(() => expect(container.querySelectorAll('.row:not(.head)').length).toBeGreaterThan(100));
    expect(screen.getByText('exemple-text.log')).toBeTruthy();

    // Histogramme présent
    expect(container.querySelectorAll('.bucket').length).toBe(80);

    // Ne garder que les erreurs via la statistique de la barre supérieure
    fireEvent.click(screen.getByTitle('N’afficher que les erreurs'));
    const rows = container.querySelectorAll('.row:not(.head)');
    expect(rows.length).toBeGreaterThan(0);
    expect(Array.from(rows).every((r) => r.classList.contains('r-error') || r.classList.contains('r-fatal'))).toBe(true);

    // Regroupement
    fireEvent.click(screen.getByRole('button', { name: 'Regrouper les répétitions' }));
    expect(container.querySelector('.gcount')).toBeTruthy();

    // Détail puis contexte
    fireEvent.click(container.querySelector('.row.r-error')!);
    expect(container.querySelector('.detail')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /Voir le contexte/ }));
    expect(screen.getByText(/entrées voisines/)).toBeTruthy();
    expect(container.querySelector('.row.dim')).toBeTruthy();

    // Recherche texte (différée)
    fireEvent.click(screen.getByRole('button', { name: 'Revenir aux résultats' }));
    fireEvent.change(screen.getByLabelText('Rechercher dans les logs'), { target: { value: 'postgres' } });
    await waitFor(() => expect(container.querySelector('.hit')).toBeTruthy());

    // Fermeture
    fireEvent.click(screen.getByRole('button', { name: 'Fermer le fichier' }));
    expect(screen.getByText(/enfin lisibles/)).toBeTruthy();
  });

  it('lit l’exemple Windows et le texte collé', async () => {
    const { container } = render(<App />);
    fireEvent.click(screen.getByRole('button', { name: /Journal Windows/ }));
    await waitFor(() => expect(screen.getByText(/Export CSV Windows/)).toBeTruthy());
    fireEvent.click(screen.getByRole('button', { name: 'Fermer le fichier' }));

    fireEvent.click(screen.getByRole('button', { name: /Coller du texte/ }));
    fireEvent.change(screen.getByLabelText('Lignes de log à analyser'), { target: { value: '2026-11-27 10:12:03 ERROR [db] Connexion refusée\n2026-11-27 10:12:05 INFO reprise' } });
    fireEvent.click(screen.getByRole('button', { name: 'Analyser' }));
    await waitFor(() => expect(container.querySelectorAll('.row:not(.head)').length).toBe(2));
  });
});
