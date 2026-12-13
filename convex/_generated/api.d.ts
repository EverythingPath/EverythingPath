/* eslint-disable */
/**
 * Generated `api` utility.
 *
 * THIS CODE IS AUTOMATICALLY GENERATED.
 *
 * To regenerate, run `npx convex dev`.
 * @module
 */

import type * as campaign from "../campaign.js";
import type * as canonicalDraftPersistence from "../canonicalDraftPersistence.js";
import type * as canonicalHistory from "../canonicalHistory.js";
import type * as canonicalLedger from "../canonicalLedger.js";
import type * as canonicalPersistenceFixtures from "../canonicalPersistenceFixtures.js";
import type * as canonicalSetup from "../canonicalSetup.js";
import type * as character from "../character.js";
import type * as clerk from "../clerk.js";
import type * as cutover from "../cutover.js";
import type * as data_spells from "../data/spells.js";
import type * as e2eFixtures from "../e2eFixtures.js";
import type * as http from "../http.js";
import type * as legacyRetirement from "../legacyRetirement.js";
import type * as lib_acceptedCampaignFixture from "../lib/acceptedCampaignFixture.js";
import type * as lib_campaignRuntime from "../lib/campaignRuntime.js";
import type * as lib_canonicalCharacters from "../lib/canonicalCharacters.js";
import type * as lib_canonicalConfirmation from "../lib/canonicalConfirmation.js";
import type * as lib_canonicalDraftPersistenceAuthority from "../lib/canonicalDraftPersistenceAuthority.js";
import type * as lib_canonicalDraftStorage from "../lib/canonicalDraftStorage.js";
import type * as lib_canonicalDraftTargets from "../lib/canonicalDraftTargets.js";
import type * as lib_canonicalStorageValidators from "../lib/canonicalStorageValidators.js";
import type * as lib_catalogReleaseClassReach from "../lib/catalogReleaseClassReach.js";
import type * as lib_catalogReleaseImpact from "../lib/catalogReleaseImpact.js";
import type * as lib_characterMoveSpells from "../lib/characterMoveSpells.js";
import type * as lib_characterSheetAvailability from "../lib/characterSheetAvailability.js";
import type * as lib_initialCharacterBackfill from "../lib/initialCharacterBackfill.js";
import type * as lib_representativeArchetypeCatalog from "../lib/representativeArchetypeCatalog.js";
import type * as lib_representativeClassCatalog from "../lib/representativeClassCatalog.js";
import type * as lib_representativeItemCatalog from "../lib/representativeItemCatalog.js";
import type * as lib_representativeRaceCatalog from "../lib/representativeRaceCatalog.js";
import type * as lib_representativeSeeds from "../lib/representativeSeeds.js";
import type * as lib_representativeSelectionCatalog from "../lib/representativeSelectionCatalog.js";
import type * as lib_representativeSpellCatalog from "../lib/representativeSpellCatalog.js";
import type * as lib_representativeSpellEffectCatalog from "../lib/representativeSpellEffectCatalog.js";
import type * as lib_representativeSpellcastingCatalog from "../lib/representativeSpellcastingCatalog.js";
import type * as lib_representativeWeaponCatalog from "../lib/representativeWeaponCatalog.js";
import type * as lib_retiredWorkflow from "../lib/retiredWorkflow.js";
import type * as lib_spellCatalogSummary from "../lib/spellCatalogSummary.js";
import type * as lib_writeGate from "../lib/writeGate.js";
import type * as migrations from "../migrations.js";
import type * as militia from "../militia.js";
import type * as spell from "../spell.js";
import type * as types from "../types.js";
import type * as user from "../user.js";
import type * as weekBoard from "../weekBoard.js";

import type {
  ApiFromModules,
  FilterApi,
  FunctionReference,
} from "convex/server";

declare const fullApi: ApiFromModules<{
  campaign: typeof campaign;
  canonicalDraftPersistence: typeof canonicalDraftPersistence;
  canonicalHistory: typeof canonicalHistory;
  canonicalLedger: typeof canonicalLedger;
  canonicalPersistenceFixtures: typeof canonicalPersistenceFixtures;
  canonicalSetup: typeof canonicalSetup;
  character: typeof character;
  clerk: typeof clerk;
  cutover: typeof cutover;
  "data/spells": typeof data_spells;
  e2eFixtures: typeof e2eFixtures;
  http: typeof http;
  legacyRetirement: typeof legacyRetirement;
  "lib/acceptedCampaignFixture": typeof lib_acceptedCampaignFixture;
  "lib/campaignRuntime": typeof lib_campaignRuntime;
  "lib/canonicalCharacters": typeof lib_canonicalCharacters;
  "lib/canonicalConfirmation": typeof lib_canonicalConfirmation;
  "lib/canonicalDraftPersistenceAuthority": typeof lib_canonicalDraftPersistenceAuthority;
  "lib/canonicalDraftStorage": typeof lib_canonicalDraftStorage;
  "lib/canonicalDraftTargets": typeof lib_canonicalDraftTargets;
  "lib/canonicalStorageValidators": typeof lib_canonicalStorageValidators;
  "lib/catalogReleaseClassReach": typeof lib_catalogReleaseClassReach;
  "lib/catalogReleaseImpact": typeof lib_catalogReleaseImpact;
  "lib/characterMoveSpells": typeof lib_characterMoveSpells;
  "lib/characterSheetAvailability": typeof lib_characterSheetAvailability;
  "lib/initialCharacterBackfill": typeof lib_initialCharacterBackfill;
  "lib/representativeArchetypeCatalog": typeof lib_representativeArchetypeCatalog;
  "lib/representativeClassCatalog": typeof lib_representativeClassCatalog;
  "lib/representativeItemCatalog": typeof lib_representativeItemCatalog;
  "lib/representativeRaceCatalog": typeof lib_representativeRaceCatalog;
  "lib/representativeSeeds": typeof lib_representativeSeeds;
  "lib/representativeSelectionCatalog": typeof lib_representativeSelectionCatalog;
  "lib/representativeSpellCatalog": typeof lib_representativeSpellCatalog;
  "lib/representativeSpellEffectCatalog": typeof lib_representativeSpellEffectCatalog;
  "lib/representativeSpellcastingCatalog": typeof lib_representativeSpellcastingCatalog;
  "lib/representativeWeaponCatalog": typeof lib_representativeWeaponCatalog;
  "lib/retiredWorkflow": typeof lib_retiredWorkflow;
  "lib/spellCatalogSummary": typeof lib_spellCatalogSummary;
  "lib/writeGate": typeof lib_writeGate;
  migrations: typeof migrations;
  militia: typeof militia;
  spell: typeof spell;
  types: typeof types;
  user: typeof user;
  weekBoard: typeof weekBoard;
}>;

/**
 * A utility for referencing Convex functions in your app's public API.
 *
 * Usage:
 * ```js
 * const myFunctionReference = api.myModule.myFunction;
 * ```
 */
export declare const api: FilterApi<
  typeof fullApi,
  FunctionReference<any, "public">
>;

/**
 * A utility for referencing Convex functions in your app's internal API.
 *
 * Usage:
 * ```js
 * const myFunctionReference = internal.myModule.myFunction;
 * ```
 */
export declare const internal: FilterApi<
  typeof fullApi,
  FunctionReference<any, "internal">
>;

export declare const components: {
  aggregate: import("@convex-dev/aggregate/_generated/component.js").ComponentApi<"aggregate">;
};
