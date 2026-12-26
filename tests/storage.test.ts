import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { createInitialCampaign, dispatchTeamToCall } from '../src/game/systems/CampaignEngine';
import {
  deleteCampaign,
  deleteSaveSlot,
  exportCampaignToJson,
  importCampaignFromJson,
  listSaveSlots,
  loadCampaign,
  loadCampaignFromSlot,
  saveCampaign,
  saveCampaignToSlot,
  validateCampaignState,
} from '../src/storage/campaignStorage';

describe('Persistência IndexedDB — Campanha VICA', () => {
  beforeEach(async () => {
    await deleteCampaign();
  });

  it('salva e recarrega a campanha preservando despachos, créditos e afinidade', async () => {
    const initial = createInitialCampaign(5000);
    const dispatched = dispatchTeamToCall(initial, initial.calls[0].id, [
      { agentId: 'agent_eddie', slot: 0 },
      { agentId: 'agent_nick', slot: 1 },
    ]);

    const saveRes = await saveCampaign(dispatched.state);
    expect(saveRes.ok).toBe(true);

    const loaded = await loadCampaign();
    expect(loaded.status).toBe('ok');
    expect(loaded.state).not.toBeNull();
    expect(loaded.state!.campaignId).toBe(initial.campaignId);
    expect(loaded.state!.dispatches).toHaveLength(1);
    expect(loaded.state!.agents.find((a) => a.id === 'agent_eddie')!.availabilityStatus).toBe(
      'traveling',
    );
  });

  it('rejeita dados corrompidos ou versão de esquema incompatível sem corromper silenciosamente', () => {
    const badJson = importCampaignFromJson('{ invalido');
    expect(badJson.status).toBe('corrupted');
    expect(badJson.state).toBeNull();

    const wrongVersion = validateCampaignState({
      schemaVersion: 999,
      campaignId: 'old',
      clockMs: 0,
      agents: [],
      calls: [],
      dispatches: [],
      credits: 0,
      reputation: 0,
    });
    expect(wrongVersion.valid).toBe(false);
    expect(wrongVersion.incompatibleVersion).toBe(true);
  });

  it('exporta e reimporta JSON de campanha validamente', () => {
    const state = createInitialCampaign(9999);
    const json = exportCampaignToJson(state);
    const imported = importCampaignFromJson(json);
    expect(imported.status).toBe('ok');
    expect(imported.state!.campaignId).toBe(state.campaignId);
  });

  it('suporta 5 slots de save independentes no IndexedDB', async () => {
    await deleteSaveSlot('slot_1');
    await deleteSaveSlot('slot_2');
    const c1 = createInitialCampaign(1001, undefined, { mode: 'skyfall' });
    const c2 = createInitialCampaign(2002, undefined, { mode: 'supernovas' });

    await saveCampaignToSlot('slot_1', c1);
    await saveCampaignToSlot('slot_2', c2);

    const slots = await listSaveSlots();
    expect(slots).toHaveLength(5);
    expect(slots[0].campaignName).toBe('Campanha Skyfall');
    expect(slots[1].campaignName).toBe('Campanha Supernovas');
    expect(slots[2].empty).toBe(true);

    const loaded2 = await loadCampaignFromSlot('slot_2');
    expect(loaded2.status).toBe('ok');
    expect(loaded2.state!.campaignMode).toBe('supernovas');
  });
});
