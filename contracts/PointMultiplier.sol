// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

/// @title PointMultiplier
/// @notice Middleware between Point Allocation and Payout phases.
///         Applies a scaling multiplier to base points based on issue age
///         and criticality tags sourced from a metadata URI.
contract PointMultiplier {
    // ── Constants ────────────────────────────────────────────────────────────

    /// @dev Represents 1.00x (100 basis points = 1.0)
    uint256 public constant BASE_DECIMALS = 100;

    /// @dev +0.20x for issues open longer than STALE_THRESHOLD days (Maintenance Gap)
    uint256 public constant STALE_BONUS = 20;

    /// @dev +0.50x for issues tagged Critical
    uint256 public constant CRITICAL_BONUS = 50;

    /// @dev Age threshold (days) after which the stale bonus applies
    uint256 public constant STALE_THRESHOLD = 30;

    // ── State ─────────────────────────────────────────────────────────────────

    /// @notice URI pointing to off-chain metadata (issue tags, difficulty, age)
    string public metadataURI;

    address public owner;

    // ── Events ────────────────────────────────────────────────────────────────

    event MetadataURIUpdated(string newURI);

    // ── Constructor ───────────────────────────────────────────────────────────

    constructor(string memory _metadataURI) {
        metadataURI = _metadataURI;
        owner = msg.sender;
    }

    // ── Admin ─────────────────────────────────────────────────────────────────

    /// @notice Update the metadata URI (owner only)
    function setMetadataURI(string calldata _uri) external {
        require(msg.sender == owner, "Not owner");
        metadataURI = _uri;
        emit MetadataURIUpdated(_uri);
    }

    // ── Core Logic ────────────────────────────────────────────────────────────

    /// @notice Compute the effective multiplier (in BASE_DECIMALS units)
    /// @param daysOpen  Number of days the issue has been open
    /// @param isCritical Whether the issue carries a "Critical" tag
    /// @return multiplier  e.g. 170 means 1.70x
    function getMultiplier(
        uint256 daysOpen,
        bool isCritical
    ) public pure returns (uint256 multiplier) {
        multiplier = BASE_DECIMALS;
        if (daysOpen > STALE_THRESHOLD) multiplier += STALE_BONUS;
        if (isCritical) multiplier += CRITICAL_BONUS;
    }

    /// @notice Apply the multiplier to a base point value
    /// @param basePoints  Raw points before scaling
    /// @param daysOpen    Days the issue has been open
    /// @param isCritical  True if the issue is tagged Critical
    /// @return Scaled point total
    function calculateMultipliedPoints(
        uint256 basePoints,
        uint256 daysOpen,
        bool isCritical
    ) public pure returns (uint256) {
        return (basePoints * getMultiplier(daysOpen, isCritical)) / BASE_DECIMALS;
    }
}
