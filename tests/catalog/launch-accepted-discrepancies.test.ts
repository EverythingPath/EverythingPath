// @vitest-environment node
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { expect, it } from 'vitest';
import { createLaunchAuditRow } from '../../scripts/catalog/launch-inventory-document';
import { inspectLaunchInventory } from '../../scripts/catalog/launch-inventory';
import { launchManifestCopies } from './launch-manifest';

// discrepancies-736 (root decision 2026-12-07, PRD #251): the 110 contracts
// whose recorded source difference changes no sheet output (text only, or
// missing on both sides) are `accepted discrepancy` and carry no #736 hold;
// the 25 others stay `held discrepancy` with theirs. Each accepted key maps to
// the sha256 of its contract text at 022f64d29, the base, so the text is the
// base's.
const accepted: Record<string, string> = {
  'rule/advanced/bonus-spell/195':
    '620acccfbf8bf33b37e3e0320d18585e25e421e7a00cede73ec55e100fb502bf',
  'rule/advanced/native-comparison/1':
    '11e99b258ac9a56413c54f2e474faff5507b6a162b4390928686a55a22a305e7',
  'rule/advanced/native-comparison/10':
    '2b6cb3eb6c8774feaa1c06d88ccdd4975964234e43b96751ecff4ac81b8d5db7',
  'rule/advanced/native-comparison/101':
    '7680d3c47d865f2fed087d61b90f9ecbfe4947ea5a278729c18f0b60a390072a',
  'rule/advanced/native-comparison/106':
    '2058d77e4f4fbfe717a3266adfc87fa1ac48ab3b47fdf447df6f0d955c312c0c',
  'rule/advanced/native-comparison/11':
    '37ed212da9fadd31d34ca7c5c7e85b25d869a315d518bf37f3ab4df9a924ca6a',
  'rule/advanced/native-comparison/113':
    'cbf019db71b3a007d2cc1fc881763fca81c337b0fa0569767480557934d4df35',
  'rule/advanced/native-comparison/115':
    'cc4a382a776924f2825516020928e9e5d1d4f12f342fd83f3bac1f4174e32b1c',
  'rule/advanced/native-comparison/125':
    'ee8aaa1d37f37664fcc53bab8ac047f8f00b3df50eca0edbb1369ca6d1d90a39',
  'rule/advanced/native-comparison/128':
    'f3fabccc41e93b4ee65c6bc28667385bbfc8ba3fd62d52e3ea5a08887bba392f',
  'rule/advanced/native-comparison/137':
    '25ba6d569e5eae87fe6d81d290cc647d19bc62fe30df3c74a974ba360e4d9904',
  'rule/advanced/native-comparison/149':
    '5b911030beffe47c02ee139df0fc06b0f45e368738f9fdb1cf00a443cabc1e67',
  'rule/advanced/native-comparison/161':
    'b96f82ba8200de13f9c0318341e648ca0c14a4897b2f2661a25d80c1ae5f2e84',
  'rule/advanced/native-comparison/170':
    '12cc3ecb950ae06ad9c244448f7ed5938cd1b03a9cedff8c0b21b5c94f3e97e2',
  'rule/advanced/native-comparison/173':
    'e0d865596f1b638b811e24f6c3164b9cf2d49e7fb691e6b5c05e61c3818487b9',
  'rule/advanced/native-comparison/176':
    'c68a338be01e7a118d89313191e6acaaa1cb717de7ff34bb8c6c80f9a8e68575',
  'rule/advanced/native-comparison/193':
    'bcbaac848109a676f8172f053e44a3a99fda3097195dd3e6a4d7f28443a780c3',
  'rule/advanced/native-comparison/197':
    '0f0516f9c359cd3cc645c695fd8cdf410e90e2221a7f6a7ce36e56b05e707c5d',
  'rule/advanced/native-comparison/198':
    '980fa77aa020ba4969f349cd42044fb76ac1bbe873ce1d12866f95787cfc49b5',
  'rule/advanced/native-comparison/2':
    'f179386162cdb27c0b71ce2d9c6be32cc1ec7e7ead4dbf1d0be62b3afa3003b4',
  'rule/advanced/native-comparison/20':
    'ee0c53d233c6b613f594d0671ae20099ae7518bb401e06870a3e1777efe596fd',
  'rule/advanced/native-comparison/213':
    '70f6a0109c6d78c2b33cd43afc763a08ef4b4c968ccfe91c2f25dafa9f65921c',
  'rule/advanced/native-comparison/219':
    '311e5f2e4250c0e769149682364dea6799d8d769ab25e02bc7f3c2da166138cd',
  'rule/advanced/native-comparison/223':
    'b0a529dfc622e92663498d37a693516d41f4c6b427b470ff73b3a1d6e9f51e74',
  'rule/advanced/native-comparison/224':
    'd03648cd911945fdc2707ae4ab8f0f6a9ed14972feb5df49c58468fe013c69d4',
  'rule/advanced/native-comparison/228':
    '8e9f6d8542c6d24438143ff5423277d30d8c3284b9b9077817050ae78faad66e',
  'rule/advanced/native-comparison/231':
    'ac32346a6df4b62d7e26d2f5b7fbb6d7b54e3d0bfa62ae9fd535c4ab7917c6ce',
  'rule/advanced/native-comparison/232':
    'f1657b9ff7cca192f5ebada10d1836d0376b8bcc05d82ee77ab2c610b47d50a9',
  'rule/advanced/native-comparison/233':
    '70f5b9ff89430cad06a411e595148b9d3c4b7a51f0477383a6ebb25d2583cdeb',
  'rule/advanced/native-comparison/234':
    'dc3499ca673f8b990ef571d2922cb99c538aa08633e96e6a6101716398ce9991',
  'rule/advanced/native-comparison/236':
    '95d0d62ffc469769eb02801aab0368749d548a79b17896c938b5ceb3bf84a332',
  'rule/advanced/native-comparison/237':
    '09aaa41a54b61567363b81cf6643ce6517ef87491f7d55f2d30f725390d63175',
  'rule/advanced/native-comparison/238':
    '71753b05bc7b6c071796f43825cc55432f436e5571864da5669f9ba159f69805',
  'rule/advanced/native-comparison/240':
    'eca3bc066abca3085d1b09067eb640482504f5f576fbfdaa40f39ff00c7b075a',
  'rule/advanced/native-comparison/241':
    '66051713bb70f49dd587b78c35014c37d88e83f4b8f5029caca7e37b1624f696',
  'rule/advanced/native-comparison/242':
    'a03fa932e81989ea611b7a73ee20daa53a72a90031abbbf4e51101fe87d34ca7',
  'rule/advanced/native-comparison/244':
    'e87d5b860a011a1bc24901c9fc14eefb0dbbcfea35e02c1cc6e0be9ac64b30f3',
  'rule/advanced/native-comparison/245':
    '51b7286f79c9b4830685cd12c36483972373a82161292878722000d0712cc94a',
  'rule/advanced/native-comparison/247':
    '5846f3cc1a7603394e85192aa05b6558016aa5778118c3d736325139ccc15aaf',
  'rule/advanced/native-comparison/248':
    'fe8e5a4b9e24bfee1a1c556e3b1bb206b0df4104e9c5d1e67375dd7b7002cc20',
  'rule/advanced/native-comparison/249':
    '3dcf80a68647b822837c0c7394a13b24129bebe81d79b9881a485a8ea1a4046f',
  'rule/advanced/native-comparison/251':
    '2d95e253ecc7f244b1efde3eb4a73bc97cb09096a7acf8fa03f1d9a94bde0717',
  'rule/advanced/native-comparison/252':
    'e51cb49f90391c73d4de625504a39719f02512f7f43543b04a0e7e619d1357d0',
  'rule/advanced/native-comparison/255':
    '7930973536cf826f97006a5a70e86797f210d17746ec484d436d1efc7e65e020',
  'rule/advanced/native-comparison/256':
    '8b58f27ee2e703826f0153eaa1a2f307500ba1d85b47e85f31543b2d2c31cd4d',
  'rule/advanced/native-comparison/257':
    '328adb40e3041771449c499c6e82dd6d54ba52d1ce1548b38669ee11c9c2aa86',
  'rule/advanced/native-comparison/258':
    'a79b9cdf03275bed392e779c9d43e4f9c81dbe6d64356d3cf9bdf9b356a7d9a7',
  'rule/advanced/native-comparison/259':
    '492088b4592013a57f6b5a1e81bb1f624266e923a9345276be528ed68d0d4831',
  'rule/advanced/native-comparison/260':
    '844c2a87ab83d3c2d0673a84f088a67c08c3506a1611dfe088f23be687229f5e',
  'rule/advanced/native-comparison/262':
    '43b2db569fd91592c03ffae331028c768f19750b1c1d0c02050a90ca3a5649f6',
  'rule/advanced/native-comparison/264':
    'f544ba7c02370e2052d9a96fb9ac96579763420aedbf295cc081dba6300cb928',
  'rule/advanced/native-comparison/265':
    '52decf7bec475b3a3471c3799db57cde210c72cbbf1e746cf70f5156e293f4c1',
  'rule/advanced/native-comparison/266':
    '9db218e780cf5d8a517cf1cb90d59bac4a7cf401bbf35306aa67cc8b7a3bff73',
  'rule/advanced/native-comparison/267':
    '424d3bf1b7787a26bd816f3836e79bb53fba6858cd86f42658ddfc3491b714b7',
  'rule/advanced/native-comparison/269':
    '082b5b1c0c03226d37835884ec12c52a395ea599db15110efc13b6ff5448c51d',
  'rule/advanced/native-comparison/270':
    '2859bc1cfcdc65975bf7aa0673f4ffa0a788a9fcbe83f5212426c177e80ab0c4',
  'rule/advanced/native-comparison/271':
    '9d9814d7dac32ace3823a88bae48562b8b071416cfe71301befd7363f42e22e2',
  'rule/advanced/native-comparison/272':
    '08c05f4408105c3a30f0f9fb8e80c200f31a7ad389586ddaa6c8d4b42afd9cd0',
  'rule/advanced/native-comparison/273':
    'b0adef23b37850141529cb2b9a3a6d5c91f6e6ca744c5ef3b8304a3ff2105c36',
  'rule/advanced/native-comparison/277':
    '9e2331440358818e07c868bada383d70662a1735a839aa2f0a7fd827309e87cb',
  'rule/advanced/native-comparison/278':
    '30c590ac88b4e9e7b303e10a38e2f9a5229b32cc95d9607e69c5c10a2ce6563b',
  'rule/advanced/native-comparison/279':
    'a12c84c3b0fdaa94bc30c0a7ec320865af4f5b6fe1541ec1e461c7c51d3e7e2b',
  'rule/advanced/native-comparison/280':
    '0eecdb64add031bf0d538fa7e07704ddeb9c51dfb770c40885b2322d1865f7be',
  'rule/advanced/native-comparison/281':
    '79a71b1fd161fae7b8ba1a49c577facb1aeb7292a7c586b5b22241e90429850c',
  'rule/advanced/native-comparison/284':
    '47ac5ee8233b6705a29295b1553cf8d9aac6a13d4596c474e419c03659a014e4',
  'rule/advanced/native-comparison/286':
    '1d3e7e76dee1746fa6858082f791bdbfbe2e29e7e9ea21e4c704678c1767378f',
  'rule/advanced/native-comparison/287':
    'ffb85bd516216e6302ab4c56e4e15b2b101ebda9ed6ee94ab6631441ffbbf444',
  'rule/advanced/native-comparison/288':
    'ce72d456fdf3a047c242f7418a0abe87bdfd1c2a24ffdcc132f4729e173afbd5',
  'rule/advanced/native-comparison/289':
    '9c746dae5f0d39944f1a962c07c56df3c2aae2136f5e7c0db3e95891f9940b51',
  'rule/advanced/native-comparison/290':
    '1504c85a4d4a4a4c083430a16d2a50d6e778e64d4f01ea7f51f3f014241f3f1d',
  'rule/advanced/native-comparison/291':
    '095a3edfb5f198a19f6ad941a0c99b3efadbb46e78ac04ea6cb8858d84c5ef03',
  'rule/advanced/native-comparison/292':
    '7c2647ff6d0690290be9cfd1eb001e301008ccc22550e446a6a7b4ac5923a7e8',
  'rule/advanced/native-comparison/293':
    'be32be62dcb9485d785a6c3861ecce0a1ad1c33641f0a24bbdb17c9a734e5c34',
  'rule/advanced/native-comparison/296':
    '328b21d843e223161e466882a8968f88b5dff9f4d0f191551c81681b8ff0769c',
  'rule/advanced/native-comparison/297':
    '5d7e73fb4756324208d762fec18250545082a240e0d93cdbb1ab1c013b289622',
  'rule/advanced/native-comparison/299':
    '5919c11f77d742e43d87365956c1b4e65ce42e8c8c996381091d1c6da963a814',
  'rule/advanced/native-comparison/304':
    '3f66925307f0029375d77054b521eb772e769e5e9df93977550fae90a5f923ca',
  'rule/advanced/native-comparison/310':
    '8190deeaf9733b153b36836ba713ea0da69b9d482972c6bbf02f5648821339d1',
  'rule/advanced/native-comparison/329':
    '3b25ef216053ca533ba33e7793b26c46cae93e98837750f989ae8c40042f0886',
  'rule/advanced/native-comparison/34':
    '1955a369abb37a6ceb891b900f6ad3c5c9d3c431352908c73707c5450a54dfee',
  'rule/advanced/native-comparison/35':
    '8480eb4819da431ce894efa9b0bc8c79bb5bc4605b0f39b2b0174f759df513e6',
  'rule/advanced/native-comparison/365':
    '2582587a8308c0b566844fb0250bd1dce1745de41ae67715f3a0e7156f997b4f',
  'rule/advanced/native-comparison/367':
    '7bd32a64ac5192c1259f98f2c1ed6284249bb3e2b430f5a347f34913dc0b61af',
  'rule/advanced/native-comparison/369':
    '8e745b3664289098ca8911a086528130a3cc4c46e0750d614cdbd28df82d014b',
  'rule/advanced/native-comparison/370':
    '2bea1be01715492d9823d22733e633b7230e03e8af94ac02900626d366fa725b',
  'rule/advanced/native-comparison/371':
    'ab98b0f523d4538307489032158f22413565c6f7e7548cd0b40c7df3b93e411e',
  'rule/advanced/native-comparison/374':
    '1d47992bdac340737c09cc1bbcc327d4334956b6f54cbad7b4d50bae89ac53b1',
  'rule/advanced/native-comparison/376':
    '944ef632cf8684c684256c4273092aba4f2596e2faf162fcd531bdcf3ed3545f',
  'rule/advanced/native-comparison/378':
    'a6cceac4ec5ffc9d02bf8d00488c40030608098c5c78c7168ffdc7d75a88f140',
  'rule/advanced/native-comparison/380':
    'f4c5d76583413d937be57fb0bdf939f25c46a815cda5aeb44742f287c8c85815',
  'rule/advanced/native-comparison/383':
    '2f1c8c9135e0f75011f13af8a83c4588d1a4a071b8cf8fb4bd28f723afffde71',
  'rule/advanced/native-comparison/385':
    'edd92a188eb7f838f893e3657743ce445161a60ffbcc2c3d5e8b702381a52728',
  'rule/advanced/native-comparison/386':
    'cfbac35082c0ac662edd9b167488d3c5ee83922336a7ab5fd056952f22f15710',
  'rule/advanced/native-comparison/39':
    '18ceedececa5be0b7d4a50eaeb5901314745085bcc276d1c829f914d153404e3',
  'rule/advanced/native-comparison/43':
    'f31e10ec3d2cde6980d563250080569ce34261f321d8583235122f732d319ac2',
  'rule/advanced/native-comparison/47':
    'ac259b523fd513aa73bb65b5399fe73dae686f176b160c594618476c0d2f9146',
  'rule/advanced/native-comparison/5':
    'c54a23eb567b84799d88bd3e2cfa16a08b05bbd63250c170d30ebd4358bc96c6',
  'rule/advanced/native-comparison/51':
    'e0bfa1ef54c527404ebfa4b392723f655c2c8f0a0d4d49230508a8dcb4ecdfcd',
  'rule/advanced/native-comparison/55':
    '3604b588afb6b2b6605efd65d8232c34661d0a62cd85ed93e49d258b071ed70b',
  'rule/advanced/native-comparison/65':
    '9cb93d3e8248f06f4dcf92e1295c50c25d24f090a7ff781c32e289ae933fefde',
  'rule/advanced/native-comparison/7':
    '795d24e7c50057da36fc538199a9035f1b662cad1348dcc254107d9724fd76a4',
  'rule/advanced/native-comparison/77':
    'c661500ac045138f5ca9d8248967cbd81b2fdb59023ced0c643d885637384b3f',
  'rule/advanced/native-comparison/8':
    'd5fafe8de7f0b166439726caaaa4fda8353071bd464c996b38af8110a55e4f5a',
  'rule/advanced/native-comparison/85':
    'efc35672811ffd3d3d0d246a7f0af22fcc5c0cd26f10a36cc8c5e9552747b8a1',
  'rule/advanced/native-comparison/87':
    '254f5cc146b582e4e66432bd2cbee233e4a41a05a7cd634844a5fb6b729c84f1',
  'rule/advanced/native-comparison/89':
    'be299da042a9eb6950b102cc643ed169b9a032bcf203b1fe8a349f4e5446dee9',
  'rule/advanced/native-comparison/9':
    '6bccca2ddfa4b59ec4d2480bb6f42cf0a6dc5ab2ab333a3c0475d412443daaad',
  'rule/advanced/native-comparison/91':
    '41fc81c1a02e2947f048a0ccca74cf7493d8e0fe76fe93a9eb14282487ded7ad',
  'rule/core/selection/pf1/w3wjj6s3N69BsMc3/style Natural Weapon/1':
    'f2ee91a43809f79ca40de33cd8727970f6b0185f76e5b00ec1e955ab0921c7b3',
  'rule/core/selection/pf1/w3wjj6s3N69BsMc3/style Natural Weapon/4':
    'f2ee91a43809f79ca40de33cd8727970f6b0185f76e5b00ec1e955ab0921c7b3',
};
const held = [
  'rule/advanced/bonus-spell/180',
  'rule/advanced/bonus-spell/181',
  'rule/advanced/bounded/7/0/5',
  'rule/advanced/choice/373',
  'rule/advanced/list/919',
  'rule/advanced/native-comparison/298',
  'rule/advanced/native-comparison/300',
  'rule/advanced/native-comparison/302',
  'rule/advanced/native-comparison/377',
  'rule/advanced/thrown-primitive/pf1-content/Av67GzsPJ0qjipZ1',
  'rule/advanced/thrown-primitive/pf1-content/WtVQV3QZvm2VHIAX',
  'rule/advanced/thrown-primitive/pf1-content/vRjWh9GGi2iUzmsF',
  'rule/advanced/thrown-tier/0',
  'rule/advanced/thrown-tier/1',
  'rule/advanced/thrown-tier/2',
  'rule/advanced/thrown-tier/3',
  'rule/advanced/thrown-tier/4',
  'rule/advanced/thrown-tier/5',
  'rule/advanced/thrown-tier/6',
  'rule/advanced/thrown-tier/7',
  'rule/core/source-discrepancy/Archery',
  'rule/core/source-discrepancy/pf1/TvgytShUvLYsIndg',
  'rule/core/spell-list/pf1/6GjOjO6r3R06fLwE/roleplaying_game/core_rulebook/cr_spells.lst:261/562',
  'rule/core/spell-list/pf1/7eZQP0MzeO2svmVF/roleplaying_game/core_rulebook/cr_spells.lst:102/196',
  'rule/core/spell-list/pf1/w3wjj6s3N69BsMc3/roleplaying_game/core_rulebook/cr_spells.lst:414/866',
];

const document: unknown = JSON.parse(
  await readFile(
    new URL(
      '../../scripts/catalog/scopes/campaign-mvp-v1.json',
      import.meta.url,
    ),
    'utf8',
  ),
);
const freshManifest = launchManifestCopies(document);
const hold736 = (
  row: { holds: { owner: { issue: number }; reason: string }[] } | undefined,
) => row?.holds.filter(({ owner }) => owner.issue === 736) ?? [];

it('accepts the 110 text-only and missing-on-both-sides discrepancies with no hold and their base text', () => {
  const manifest = freshManifest();
  expect(Object.keys(accepted)).toHaveLength(110);
  expect(
    manifest.semanticContracts
      .filter(({ qualification }) => qualification === 'accepted discrepancy')
      .map(({ id }) => id)
      .sort(),
  ).toEqual(Object.keys(accepted).sort());
  const rows = new Map(manifest.rows.map((row) => [row.key, row]));
  for (const contract of manifest.semanticContracts.filter(
    ({ id }) => id in accepted,
  )) {
    expect(
      createHash('sha256').update(contract.contract).digest('hex'),
      contract.id,
    ).toBe(accepted[contract.id]);
    const family = contract.id.startsWith('rule/core/') ? 'core' : 'advanced';
    expect(
      createLaunchAuditRow({ contract, family }).holds,
      contract.id,
    ).toEqual([]);
    expect(rows.has(contract.id), contract.id).toBe(true);
    expect(hold736(rows.get(contract.id)), contract.id).toEqual([]);
  }
});

it('keeps the 25 other recorded discrepancies held, each with its #736 hold', () => {
  const manifest = freshManifest();
  expect(held).toHaveLength(25);
  const discrepant = manifest.semanticContracts.filter(
    ({ qualification }) => qualification === 'held discrepancy',
  );
  expect(discrepant.map(({ id }) => id).sort()).toEqual([...held].sort());
  const rows = new Map(manifest.rows.map((row) => [row.key, row]));
  for (const contract of discrepant) {
    const family = contract.id.startsWith('rule/core/') ? 'core' : 'advanced';
    const hold = {
      owner: expect.objectContaining({ issue: 736 }),
      reason: `Unresolved source discrepancy: ${contract.contract}`,
    };
    expect(
      createLaunchAuditRow({ contract, family }).holds,
      contract.id,
    ).toEqual([hold]);
    expect(hold736(rows.get(contract.id)), contract.id).toEqual([hold]);
  }
});

it.each([
  {
    audit: 'core',
    acceptedKey:
      'rule/core/selection/pf1/w3wjj6s3N69BsMc3/style Natural Weapon/1',
    heldKey: 'rule/core/source-discrepancy/Archery',
  },
  {
    audit: 'advanced',
    acceptedKey: 'rule/advanced/native-comparison/91',
    heldKey: 'rule/advanced/native-comparison/300',
  },
])(
  'the $audit audit passes an accepted discrepancy without a hold and still fails a held one without its hold',
  ({ audit, acceptedKey, heldKey }) => {
    const manifest = freshManifest();
    const rows = new Map(manifest.rows.map((row) => [row.key, row]));
    const rowOf = (key: string) => {
      const row = rows.get(key);
      if (!row) throw new Error(`Missing fixture row ${key}.`);
      return row;
    };
    const acceptedRow = rowOf(acceptedKey);
    const heldRow = rowOf(heldKey);
    expect(acceptedRow.holds).toEqual([]);
    heldRow.holds = heldRow.holds.filter(({ owner }) => owner.issue !== 736);
    const holdFindings = inspectLaunchInventory(
      manifest,
    ).inventoryErrors.filter(({ code }) => code === `${audit}-source-hold`);
    expect(holdFindings.map(({ key, reason }) => ({ key, reason }))).toEqual([
      {
        key: heldKey,
        reason: 'Source differences require an explicit hold before reliance.',
      },
    ]);
  },
  120_000,
);
