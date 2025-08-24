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
 * Provides types and utilities for working with bulletin board contracts.
 *
 * @packageDocumentation
 */

import contractModule from '../../contract/src/managed/voting/contract/index.cjs';
const { Contract, ledger, pureCircuits } = contractModule;
// import { Contract, ledger, pureCircuits, State } from '../../contract/src/index';

import { type ContractAddress, convert_bigint_to_Uint8Array } from '@midnight-ntwrk/compact-runtime';
import { type Logger } from 'pino';
import {
  type VotingDerivedState,
  type VotingContract,
  type VotingProviders,
  type DeployedVotingContract,
  votingPrivateStateKey,
} from './common-types.js';
// import { Contract, ledger, pureCircuits, State } from '../../contract/src/managed/voting/contract/index.cjs';
import { type VotingPrivateState, createVotingPrivateState, witnesses } from '../../contract/src/index';
import * as utils from './utils/index.js';
import { deployContract, findDeployedContract } from '@midnight-ntwrk/midnight-js-contracts';
import { combineLatest, map, tap, from, type Observable } from 'rxjs';
import { toHex } from '@midnight-ntwrk/midnight-js-utils';

/** @internal */
const votingContractInstance: VotingContract = new Contract(witnesses);

/**
 * An API for a deployed bulletin board.
 */
export interface DeployedVotingAPI {
  readonly deployedContractAddress: ContractAddress;
  readonly state$: Observable<VotingDerivedState>;

  registerAsElector: (identityCommitment: string) => Promise<void>;
  isSelectedElector: (identityCommitment: string) => Promise<boolean>;
  submitVote: (identityCommitment: string, pin: string, publicKey: string, credential: string, weight: number, vote: number) => Promise<boolean>;
  startVoting: () => Promise<boolean>;
  stopVoting: () => Promise<boolean>;
  tally: () => Promise<boolean>;
}

/**
 * Provides an implementation of {@link DeployedVotingAPI} by adapting a deployed bulletin board
 * contract.
 *
 * @remarks
 * The `VotingPrivateState` is managed at the DApp level by a private state provider. As such, this
 * private state is shared between all instances of {@link VotingAPI}, and their underlying deployed
 * contracts. The private state defines a `'secretKey'` property that effectively identifies the current
 * user, and is used to determine if the current user is the owner of the message as the observable
 * contract state changes.
 *
 * In the future, Midnight.js will provide a private state provider that supports private state storage
 * keyed by contract address. This will remove the current workaround of sharing private state across
 * the deployed bulletin board contracts, and allows for a unique secret key to be generated for each bulletin
 * board that the user interacts with.
 */
// TODO: Update VotingAPI to use contract level private state storage.
export class VotingAPI implements DeployedVotingAPI {
  /** @internal */
  private constructor(
    public readonly deployedContract: DeployedVotingContract,
    providers: VotingProviders,
    private readonly logger?: Logger,
  ) {
    this.deployedContractAddress = deployedContract.deployTxData.public.contractAddress;
    this.state$ = combineLatest(
      [
        // Combine public (ledger) state with...
        providers.publicDataProvider.contractStateObservable(this.deployedContractAddress, { type: 'latest' }).pipe(
          map((contractState) => ledger(contractState.data)),
          tap((ledgerState) =>
            logger?.trace({
              ledgerStateChanged: {
                ledgerState: {
                  ...ledgerState
                },
              },
            }),
          ),
        ),
        // ...private state...
        //    since the private state of the bulletin board application never changes, we can query the
        //    private state once and always use the same value with `combineLatest`. In applications
        //    where the private state is expected to change, we would need to make this an `Observable`.
        from(providers.privateStateProvider.get(votingPrivateStateKey) as Promise<VotingPrivateState>),
      ],
      // ...and combine them to produce the required derived state.
      (ledgerState, privateState) => {
        return {
          ...ledgerState,
          isOwner: false, // TODO: Implement proper owner checking logic
        };
      },
    );
  }

  /**
   * Gets the address of the current deployed contract.
   */
  readonly deployedContractAddress: ContractAddress;

  /**
   * Gets an observable stream of state changes based on the current public (ledger),
   * and private state data.
   */
  readonly state$: Observable<VotingDerivedState>;

  /**
   * Registers an identity commitment as an elector in the voting system.
   *
   * @param identityCommitment The identity commitment string to register as an elector
   *
   * @remarks
   * This method calls the registerAsElector circuit from the bboard contract.
   * The identity commitment is converted to a 32-byte array before being passed to the contract.
   * This method can fail if the identity commitment is already registered as an elector.
   */
  async registerAsElector(identityCommitment: string): Promise<void> {
    this.logger?.info(`registeringAsElector: ${identityCommitment}`);

    // Convert the string identity commitment to a 32-byte array
    const identityCommitmentBytes = utils.stringToBytes32(identityCommitment);

    const txData = await this.deployedContract.callTx.registerAsElector(identityCommitmentBytes);

    this.logger?.trace({
      transactionAdded: {
        circuit: 'registerAsElector',
        txHash: txData.public.txHash,
        blockHeight: txData.public.blockHeight,
      },
    });
  }

  /**
   * Checks if an identity commitment is selected as an elector.
   *
   * @param identityCommitment The identity commitment to check
   * @returns A promise that resolves to true if the identity is selected as an elector
   */
  async isSelectedElector(identityCommitment: string): Promise<boolean> {
    this.logger?.info(`checkingIfSelectedElector: ${identityCommitment}`);

    const identityCommitmentBytes = utils.stringToBytes32(identityCommitment);
    const txData = await this.deployedContract.callTx.isSelectedElector(identityCommitmentBytes);

    this.logger?.trace({
      transactionAdded: {
        circuit: 'isSelectedElector',
        txHash: txData.public.txHash,
        blockHeight: txData.public.blockHeight,
      },
    });

    return txData.private.result;
  }

  /**
   * Submits a vote for an elector.
   *
   * @param identityCommitment The identity commitment of the elector
   * @param pin The pin for the vote
   * @param publicKey The public key
   * @param credential The credential
   * @param weight The weight of the vote
   * @param vote The vote value (0-3)
   * @returns A promise that resolves to true if the vote was submitted successfully
   */
  async submitVote(
    identityCommitment: string,
    pin: string,
    publicKey: string,
    credential: string,
    weight: number,
    vote: number
  ): Promise<boolean> {
    this.logger?.info(`submittingVote: ${identityCommitment}`);

    const identityCommitmentBytes = utils.stringToBytes32(identityCommitment);
    const pinBytes = utils.stringToBytes32(pin);
    const publicKeyBytes = utils.stringToBytes32(publicKey);
    const credentialBytes = utils.stringToBytes32(credential);

    const txData = await this.deployedContract.callTx.submitVote(
      identityCommitmentBytes,
      pinBytes,
      publicKeyBytes,
      credentialBytes,
      BigInt(weight),
      BigInt(vote)
    );

    this.logger?.trace({
      transactionAdded: {
        circuit: 'submitVote',
        txHash: txData.public.txHash,
        blockHeight: txData.public.blockHeight,
      },
    });

    return txData.private.result;
  }

  /**
   * Starts the voting process (admin only).
   *
   * @returns A promise that resolves to true if voting was started successfully
   */
  async startVoting(): Promise<boolean> {
    this.logger?.info('startingVoting');

    const txData = await this.deployedContract.callTx.startVoting();

    this.logger?.trace({
      transactionAdded: {
        circuit: 'startVoting',
        txHash: txData.public.txHash,
        blockHeight: txData.public.blockHeight,
      },
    });

    return txData.private.result;
  }

  /**
   * Stops the voting process (admin only).
   *
   * @returns A promise that resolves to true if voting was stopped successfully
   */
  async stopVoting(): Promise<boolean> {
    this.logger?.info('stoppingVoting');

    const txData = await this.deployedContract.callTx.stopVoting();

    this.logger?.trace({
      transactionAdded: {
        circuit: 'stopVoting',
        txHash: txData.public.txHash,
        blockHeight: txData.public.blockHeight,
      },
    });

    return txData.private.result;
  }

  /**
   * Tallies the votes (admin only).
   *
   * @returns A promise that resolves to true if tallying was completed successfully
   */
  async tally(): Promise<boolean> {
    this.logger?.info('tallyingVotes');

    const txData = await this.deployedContract.callTx.tally();

    this.logger?.trace({
      transactionAdded: {
        circuit: 'tally',
        txHash: txData.public.txHash,
        blockHeight: txData.public.blockHeight,
      },
    });

    return txData.private.result;
  }

  /**
   * Deploys a new bulletin board contract to the network.
   *
   * @param providers The bulletin board providers.
   * @param logger An optional 'pino' logger to use for logging.
   * @returns A `Promise` that resolves with a {@link BBoardAPI} instance that manages the newly deployed
   * {@link DeployedBBoardContract}; or rejects with a deployment error.
   */
  static async deploy(providers: VotingProviders, logger?: Logger): Promise<VotingAPI> {
    logger?.info('deployContract');

    // EXERCISE 5: FILL IN THE CORRECT ARGUMENTS TO deployContract
    const deployedBBoardContract = await deployContract<typeof votingContractInstance>(providers, {
      privateStateId: votingPrivateStateKey,
      contract: votingContractInstance,
      initialPrivateState: await VotingAPI.getPrivateState(providers),
      args: [
        { is_left: true, left: { bytes: new Uint8Array(32) }, right: { bytes: new Uint8Array(32) } }, // initialOwner
        "QmcRD4wkPPi6dig81r5sLj9Zm1gDCL4zgpEj9CfuRrGbzF", // _proposalCid
        { credentialHash: "exampleCredentialHash", weight: 100n }, // _proposalReqs
        { minElectors: 5n, minPositives: 3n, minVotes: 10n, startTime: 0n, endTime: 1000n } // _proposalsParams
      ],
    });

    logger?.trace({
      contractDeployed: {
        finalizedDeployTxData: deployedBBoardContract.deployTxData.public,
      },
    });

    return new VotingAPI(deployedBBoardContract, providers, logger);
  }

  private static async getPrivateState(providers: VotingProviders): Promise<VotingPrivateState> {
    const existingPrivateState = await providers.privateStateProvider.get(votingPrivateStateKey);
    return existingPrivateState ?? createVotingPrivateState(utils.randomBytes(32));
  }
}

/**
 * A namespace that represents the exports from the `'utils'` sub-package.
 *
 * @public
 */
export * as utils from './utils/index.js';

export * from './common-types.js';
