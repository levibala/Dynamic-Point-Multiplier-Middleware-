# Dynamic Point Multiplier (Middleware)

> **Incentivize the hard problems.** This middleware contract applies a configurable multiplier to base points for issues that have been stagnant — the *Maintenance Gap* — or tagged as *Critical*, ensuring the reward pool is distributed fairly based on actual contributor effort.

---

## Table of Contents

1. [Overview](#overview)
2. [Problem Statement](#problem-statement)
3. [Architecture](#architecture)
4. [Multiplier Logic](#multiplier-logic)
5. [Contract Reference](#contract-reference)
6. [Code Walkthrough](#code-walkthrough)
7. [Usage Examples](#usage-examples)
8. [Setup & Running Tests](#setup--running-tests)
9. [Project Structure](#project-structure)

---

## Overview

The **PointMultiplier** is a pure Solidity middleware contract that slots into the Drips reward pipeline between the *Point Allocation* phase and the *Payout* phase. Its sole responsibility is to take a raw `basePoints` value and scale it upward based on two signals:

- **Maintenance Gap** — the issue has been open for more than 30 days, indicating it is harder to resolve or has been neglected.
- **Critical Tag** — the issue carries a `Critical` label, indicating high urgency or high impact.

These signals are sourced from an off-chain **Metadata URI** (e.g., an IPFS document or an API endpoint) that the contract owner can update at any time. The contract itself is stateless with respect to point calculations — both `getMultiplier` and `calculateMultipliedPoints` are `pure` functions, making them cheap to call and easy to audit.

---

## Problem Statement

In open-source bounty systems, not all issues are equal. A bug that has sat unresolved for two months is objectively harder to fix than a fresh one — it may require deeper context, more investigation, or coordination across multiple contributors. Similarly, a *Critical* security issue demands faster turnaround and carries higher risk for the contributor.

A flat point system fails to capture this nuance. Contributors who tackle the hardest problems receive the same reward as those who pick off easy wins, which creates a perverse incentive to cherry-pick simple issues and leave the hard ones unresolved.

The **PointMultiplier** solves this by applying additive bonuses that scale the reward proportionally to the difficulty signals attached to each issue.

---

## Architecture

The contract sits as a **middleware layer** in the Drips reward pipeline:

```
┌─────────────────────┐
│   Issue Tracker     │  (GitHub, Linear, Jira, etc.)
│  - daysOpen         │
│  - isCritical       │
└────────┬────────────┘
         │ off-chain metadata
         ▼
┌─────────────────────┐
│   Metadata URI      │  (IPFS / API)
│  ipfs://Qm...       │
└────────┬────────────┘
         │ read by integrator before calling contract
         ▼
┌─────────────────────┐        ┌──────────────────────┐
│  Point Allocation   │──────▶ │   PointMultiplier    │
│  (upstream phase)   │        │   (this contract)    │
│                     │        │                      │
│  basePoints: 200    │        │  getMultiplier()     │
└─────────────────────┘        │  calculateMulti...() │
                               └──────────┬───────────┘
                                          │ scaledPoints
                                          ▼
                               ┌──────────────────────┐
                               │       Payout         │
                               │  (downstream phase)  │
                               └──────────────────────┘
```

**Data flow:**

1. The upstream *Point Allocation* phase determines a raw `basePoints` value for a resolved issue.
2. An integrator (off-chain service or on-chain caller) reads `daysOpen` and `isCritical` from the Metadata URI.
3. Those values are passed into `calculateMultipliedPoints`, which returns the scaled point total.
4. The scaled total is forwarded to the *Payout* phase for distribution.

The contract owner can update the Metadata URI at any time via `setMetadataURI`, allowing the off-chain data source to be migrated without redeploying the contract.

---

## Multiplier Logic

Bonuses are **additive**, not multiplicative. The effective multiplier is computed as:

```
multiplier = BASE_DECIMALS
           + (daysOpen > 30  ? STALE_BONUS    : 0)
           + (isCritical     ? CRITICAL_BONUS : 0)
```

Then applied to base points:

```
scaledPoints = (basePoints × multiplier) / BASE_DECIMALS
```

| Condition | Bonus | Effective Multiplier | Example (200 pts) |
|---|---|---|---|
| Default (fresh, non-critical) | — | 1.00x (`100`) | 200 |
| `daysOpen > 30` (Maintenance Gap) | +0.20x | 1.20x (`120`) | 240 |
| `isCritical == true` | +0.50x | 1.50x (`150`) | 300 |
| Both conditions | +0.70x | 1.70x (`170`) | 340 |

> **Why integer math?** Solidity has no native floating-point. `BASE_DECIMALS = 100` acts as a fixed-point denominator, keeping all arithmetic in integers while preserving two decimal places of precision for the multiplier.

---

## Contract Reference

### Constants

| Name | Value | Description |
|---|---|---|
| `BASE_DECIMALS` | `100` | Represents 1.00x. All multipliers are relative to this. |
| `STALE_BONUS` | `20` | Added when `daysOpen > STALE_THRESHOLD`. Represents +0.20x. |
| `CRITICAL_BONUS` | `50` | Added when `isCritical == true`. Represents +0.50x. |
| `STALE_THRESHOLD` | `30` | Minimum days open (exclusive) to trigger the stale bonus. |

### State Variables

| Name | Type | Description |
|---|---|---|
| `metadataURI` | `string` | URI of the off-chain metadata document (IPFS, HTTPS, etc.). |
| `owner` | `address` | Deployer address. Only account permitted to update `metadataURI`. |

### Events

| Event | Parameters | Emitted When |
|---|---|---|
| `MetadataURIUpdated` | `string newURI` | Owner successfully calls `setMetadataURI`. |

### Functions

---

#### `getMultiplier`

```solidity
function getMultiplier(
    uint256 daysOpen,
    bool isCritical
) public pure returns (uint256 multiplier)
```

Returns the effective multiplier in `BASE_DECIMALS` units. Does **not** apply it to any point value — useful when you need to inspect or log the multiplier independently.

| Parameter | Type | Description |
|---|---|---|
| `daysOpen` | `uint256` | Number of days the issue has been open. |
| `isCritical` | `bool` | Whether the issue carries a Critical tag. |

**Returns:** `uint256` — e.g., `170` means 1.70x.

---

#### `calculateMultipliedPoints`

```solidity
function calculateMultipliedPoints(
    uint256 basePoints,
    uint256 daysOpen,
    bool isCritical
) public pure returns (uint256)
```

Applies the multiplier to `basePoints` and returns the scaled result. This is the primary function called by the downstream payout phase.

| Parameter | Type | Description |
|---|---|---|
| `basePoints` | `uint256` | Raw points assigned by the Point Allocation phase. |
| `daysOpen` | `uint256` | Number of days the issue has been open. |
| `isCritical` | `bool` | Whether the issue carries a Critical tag. |

**Returns:** `uint256` — scaled point total.

---

#### `setMetadataURI`

```solidity
function setMetadataURI(string calldata _uri) external
```

Updates the off-chain metadata URI. Reverts with `"Not owner"` if called by any address other than the deployer. Emits `MetadataURIUpdated` on success.

---

## Code Walkthrough

### Full Contract

```solidity
// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

/// @title PointMultiplier
/// @notice Middleware between Point Allocation and Payout phases.
///         Applies a scaling multiplier to base points based on issue age
///         and criticality tags sourced from a metadata URI.
contract PointMultiplier {

    uint256 public constant BASE_DECIMALS   = 100; // 1.00x baseline
    uint256 public constant STALE_BONUS     = 20;  // +0.20x for stale issues
    uint256 public constant CRITICAL_BONUS  = 50;  // +0.50x for critical issues
    uint256 public constant STALE_THRESHOLD = 30;  // days before stale bonus applies

    string  public metadataURI;
    address public owner;

    event MetadataURIUpdated(string newURI);

    constructor(string memory _metadataURI) {
        metadataURI = _metadataURI;
        owner = msg.sender;
    }

    /// @notice Update the metadata URI (owner only)
    function setMetadataURI(string calldata _uri) external {
        require(msg.sender == owner, "Not owner");
        metadataURI = _uri;
        emit MetadataURIUpdated(_uri);
    }

    /// @notice Returns the effective multiplier in BASE_DECIMALS units
    function getMultiplier(
        uint256 daysOpen,
        bool isCritical
    ) public pure returns (uint256 multiplier) {
        multiplier = BASE_DECIMALS;
        if (daysOpen > STALE_THRESHOLD) multiplier += STALE_BONUS;
        if (isCritical)                 multiplier += CRITICAL_BONUS;
    }

    /// @notice Applies the multiplier to basePoints and returns the scaled total
    function calculateMultipliedPoints(
        uint256 basePoints,
        uint256 daysOpen,
        bool isCritical
    ) public pure returns (uint256) {
        return (basePoints * getMultiplier(daysOpen, isCritical)) / BASE_DECIMALS;
    }
}
```

### Step-by-step: Stale + Critical Issue

```solidity
// Scenario: 200 base points, issue open 45 days, tagged Critical

// Step 1 — compute multiplier
uint256 m = BASE_DECIMALS;          // m = 100
if (45 > 30) m += STALE_BONUS;     // m = 120  (+0.20x Maintenance Gap)
if (true)    m += CRITICAL_BONUS;  // m = 170  (+0.50x Critical tag)

// Step 2 — scale points
uint256 scaled = (200 * 170) / 100; // scaled = 340

// Equivalent single call:
uint256 points = pm.calculateMultipliedPoints(200, 45, true); // → 340
```

### Step-by-step: Boundary Condition (exactly 30 days)

```solidity
// daysOpen == 30 does NOT trigger the stale bonus (condition is strictly > 30)
uint256 m = pm.getMultiplier(30, false); // → 100  (1.00x, no bonus)
uint256 m = pm.getMultiplier(31, false); // → 120  (1.20x, stale bonus applied)
```

---

## Usage Examples

### Calling from another contract

```solidity
interface IPointMultiplier {
    function calculateMultipliedPoints(
        uint256 basePoints,
        uint256 daysOpen,
        bool isCritical
    ) external pure returns (uint256);
}

contract PayoutPhase {
    IPointMultiplier public multiplier;

    constructor(address _multiplier) {
        multiplier = IPointMultiplier(_multiplier);
    }

    function payout(address contributor, uint256 basePoints, uint256 daysOpen, bool isCritical) external {
        uint256 scaled = multiplier.calculateMultipliedPoints(basePoints, daysOpen, isCritical);
        // ... distribute `scaled` points to contributor
    }
}
```

### Calling from JavaScript (ethers.js)

```js
const pm = await ethers.getContractAt("PointMultiplier", DEPLOYED_ADDRESS);

const scaled = await pm.calculateMultipliedPoints(
  200,   // basePoints
  45,    // daysOpen
  true   // isCritical
);

console.log(scaled.toString()); // "340"
```

### Updating the Metadata URI (owner only)

```js
const tx = await pm.setMetadataURI("ipfs://QmNewHash...");
await tx.wait();
// Emits: MetadataURIUpdated("ipfs://QmNewHash...")
```

---

## Setup & Running Tests

**Prerequisites:** Node.js ≥ 18, npm

```bash
# Install dependencies
npm install

# Compile contracts
npx hardhat compile

# Run the full test suite
npx hardhat test
```

Expected output:

```
  PointMultiplier
    ✔ exposes correct constants
    ✔ stores the initial metadata URI
    ✔ allows owner to update metadata URI
    ✔ reverts when non-owner updates metadata URI
    ✔ returns 1.00x for fresh, non-critical issue
    ✔ returns 1.20x for stale issue (daysOpen > 30)
    ✔ returns 1.50x for critical, fresh issue
    ✔ returns 1.70x for stale + critical issue
    ✔ does NOT apply stale bonus at exactly 30 days
    ✔ returns base points unchanged at 1.00x
    ✔ scales correctly at 1.20x (stale)
    ✔ scales correctly at 1.50x (critical)
    ✔ scales correctly at 1.70x (stale + critical)
    ✔ returns 0 for zero base points

  14 passing
```

---

## Project Structure

```
Dynamic Point Multiplier (Middleware)/
├── contracts/
│   └── PointMultiplier.sol      # Middleware contract
├── test/
│   └── PointMultiplier.test.js  # Hardhat/Chai test suite (14 tests)
├── hardhat.config.js            # Hardhat configuration (Solidity 0.8.24)
├── package.json
└── README.md
```
