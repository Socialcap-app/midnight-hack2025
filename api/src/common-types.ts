// This file is part of midnightntwrk/example-counter.
// Copyright (C) 2025 Midnight Foundation
// SPDX-License-Identifier: Apache-2.0
// Licensed under the Apache License, Version 2.0 (the "License");
// You may not use this file except in compliance with the License.
// You may obtain a copy of the License at
//
// http://www.apache.org/licenses/LICENSE-2.0
//
// Unless required by applicable law or agreed to in writing, software
// distributed under the License is distributed on an "AS IS" BASIS,
// WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
// See the License for the specific language governing permissions and
// limitations under the License.

/**
 * Bulletin board common types and abstractions.
 *
 * @module
 */

import { type MidnightProviders } from '@midnight-ntwrk/midnight-js-types';
import { type FoundContract } from '@midnight-ntwrk/midnight-js-contracts';
import type { VotingPrivateState, Contract, Witnesses, ProposalParamsType, ProposalReqsType, VotingState } from '../../contract/src/index';

export const votingPrivateStateKey = 'votingPrivateState';
export type PrivateStateId = typeof votingPrivateStateKey;

/**
 * The private states consumed throughout the application.
 *
 * @remarks
 * {@link PrivateStates} can be thought of as a type that describes a schema for all
 * private states for all contracts used in the application. Each key represents
 * the type of private state consumed by a particular type of contract.
 * The key is used by the deployed contract when interacting with a private state provider,
 * and the type (i.e., `typeof PrivateStates[K]`) represents the type of private state
 * expected to be returned.
 *
 * Since there is only one contract type for the bulletin board example, we only define a
 * single key/type in the schema.
 *
 * @public
 */
export type PrivateStates = {
  /**
   * Key used to provide the private state for {@link VotingContract} deployments.
   */
  readonly votingPrivateState: VotingPrivateState;
};

/**
 * Represents a bulletin board contract and its private state.
 *
 * @public
 */
export type VotingContract = Contract<VotingPrivateState, Witnesses<VotingPrivateState>>;

/**
 * The keys of the circuits exported from {@link VotingContract}.
 *
 * @public
 */
export type VotingCircuitKeys = Exclude<keyof VotingContract['impureCircuits'], number | symbol>;

/**
 * The providers required by {@link VotingContract}.
 *
 * @public
 */
export type VotingProviders = MidnightProviders<VotingCircuitKeys, PrivateStateId, VotingPrivateState>;

/**
 * A {@link VotingContract} that has been deployed to the network.
 *
 * @public
 */
export type DeployedVotingContract = FoundContract<VotingContract>;

/**
 * A type that represents the derived combination of public (or ledger), and private state.
 */
export type VotingDerivedState = {
  proposalCid: string;
  proposalReqs: ProposalReqsType;
  proposalParams: ProposalParamsType;
  allElectors: {
    isEmpty(): boolean;
    size(): bigint;
    member(elem_0: Uint8Array): boolean;
    [Symbol.iterator](): Iterator<Uint8Array>
  };
  selectedElectors: {
    isEmpty(): boolean;
    size(): bigint;
    member(elem_0: Uint8Array): boolean;
    [Symbol.iterator](): Iterator<Uint8Array>
  };
  electorNullifiers: {
    isEmpty(): boolean;
    size(): bigint;
    member(elem_0: Uint8Array): boolean;
    [Symbol.iterator](): Iterator<Uint8Array>
  };
  votingState: VotingState;
  encriptionKey: Uint8Array;

  /**
   * A readonly flag that determines if the current message was posted by the current user.
   *
   * @remarks
   * The `owner` property of the public (or ledger) state is the public key of the message owner, while
   * the `secretKey` property of {@link VotingPrivateState} is the secret key of the current user. If
   * `owner` corresponds to the public key derived from `secretKey`, then `isOwner` is `true`.
   */
  readonly isOwner: boolean;
};

// TODO: for some reason I needed to include "@midnight-ntwrk/wallet-sdk-address-format": "1.0.0-rc.1", should we bump in to rc-2 ?
