import { convexTest } from 'convex-test';
import { withSheetCatalog } from './character-sheet-catalog';
import { api } from '../convex/_generated/api';
import schema from '../convex/schema';

type Modules = Record<string, () => Promise<unknown>>;
const createTest = (modules: Modules) => convexTest(schema, modules);

type Campaign = {
  name: string;
  namespace: string;
  caseKey?: string;
  demo?: boolean;
  players?: ('member' | 'outsider')[];
};

export async function sheetCampaign(
  t: ReturnType<typeof createTest>,
  {
    name,
    namespace,
    caseKey = namespace,
    demo,
    players = ['member', 'outsider'],
  }: Campaign,
) {
  const campaignId = await t.run(async (ctx) => {
    for (const person of ['owner', ...players]) {
      await ctx.db.insert('user', {
        tokenIdentifier: `test|${person}`,
        orgIds: [
          { orgId: person === 'outsider' ? 'other' : 'org', role: 'member' },
        ],
        ...(demo && { characterSheetDemo: true }),
      });
    }
    return ctx.db.insert('campaign', {
      name,
      description: '',
      organizationId: 'org',
      ownerId: 'test|owner',
      e2eFixture: {
        namespace,
        version: 1,
        workerKey: '0',
        caseKey,
        campaignKey: caseKey,
      },
    });
  });
  return {
    campaignId,
    owner: t.withIdentity({ tokenIdentifier: 'test|owner' }),
    member: t.withIdentity({ tokenIdentifier: 'test|member' }),
    outsider: t.withIdentity({ tokenIdentifier: 'test|outsider' }),
  };
}

export async function campaignPc(
  modules: Modules,
  campaign: Campaign,
  name = 'Vessa',
) {
  const t = createTest(modules);
  const actors = await sheetCampaign(t, campaign);
  const characterId = await actors.owner.mutation(api.characterSheet.create, {
    organizationId: 'org',
    campaignId: actors.campaignId,
    name,
    kind: 'pc',
    operationId: 'create',
  });
  return { t, ...actors, characterId };
}

export async function fighterFixture(modules: Modules) {
  const { t, owner, member, outsider, campaignId, characterId } =
    await campaignPc(modules, { name: 'Skills fixture', namespace: 'skills' });
  const scope = { organizationId: 'org', characterId };
  const initial = withSheetCatalog(
    await owner.query(api.characterSheet.read, scope),
  );
  const level = initial?.entries.find((entry) => entry.kind === 'classLevel');
  const fighter = initial?.catalogEntries.find(
    (entry) => entry.ruleIdentity === 'fighter',
  );
  if (!level || !fighter) throw new Error('Missing fixture level/class');
  return { t, owner, member, outsider, campaignId, scope, level, fighter };
}
