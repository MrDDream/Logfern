import { describe, expect, it, vi } from 'vitest';
import { makeSample } from './samples';
import type { WorkerMessage, WorkerRequest } from './loadWorker';

// Faux Worker : charge le vrai module du worker et relie les deux sens par clonage structuré,
// comme le ferait le navigateur. Vérifie le protocole de bout en bout.
type Scope = { postMessage: (m: WorkerMessage, transfer?: Transferable[]) => void; onmessage: ((e: { data: WorkerRequest }) => void) | null };
let current: { onmessage: ((e: { data: WorkerMessage }) => void) | null } | null = null;
// Portée globale du worker, unique : le module n'est évalué qu'une fois
const scope: Scope = {
  onmessage: null,
  postMessage: (m, transfer) => current?.onmessage?.({ data: structuredClone(m, { transfer: transfer as never }) }),
};
class FakeWorker {
  onmessage: ((e: { data: WorkerMessage }) => void) | null = null;
  onerror: (() => void) | null = null;
  postMessage(req: WorkerRequest) {
    // Le dernier worker créé reçoit les réponses
    current = { onmessage: (e) => this.onmessage?.(e) }; setTimeout(() => scope.onmessage?.({ data: structuredClone(req) }), 0); }
  terminate() {}
}

async function withFakeWorker<T>(run: () => Promise<T>): Promise<T> {
  vi.stubGlobal('self', scope);
  await import('./loadWorker');
  vi.stubGlobal('Worker', FakeWorker);
  try { return await run(); } finally { vi.unstubAllGlobals(); }
}

describe('chargement dans un worker', () => {
  it('rend les mêmes données que le fil principal, avec le diagnostic', async () => {
    const { openText } = await import('./loadClient');
    const text = makeSample('syslog', 'en').text;
    const steps: number[] = [];
    const res = await withFakeWorker(async () => {
      const r = await openText(text, 'sys.log', text.length, (s) => { if (s.pct !== null) steps.push(s.pct); });
      return { data: r.data, issues: await r.issues };
    });
    expect(res.data.entries).toHaveLength(540);
    expect(res.data.entries[10].id).toBe(10);
    expect(res.data.fileName).toBe('sys.log');
    expect(steps[steps.length - 1]).toBe(1);
    const ssh = res.issues.find((i) => i.rule.id === 'ssh-bruteforce')!;
    expect(ssh.count).toBe(ssh.ids.size);
    expect(ssh.sample).toBe(res.data.entries[ssh.sample.id]);
    expect(typeof ssh.rule.test).toBe('function');
  });

  it('remonte les erreurs de chargement avec leur code', async () => {
    const { openText } = await import('./loadClient');
    await expect(withFakeWorker(() => openText('   \n', 'vide.log', 4, () => {}))).rejects.toMatchObject({ code: 'empty', file: 'vide.log' });
  });
});
