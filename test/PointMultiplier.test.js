const { expect } = require("chai");
const { ethers } = require("hardhat");

describe("PointMultiplier", function () {
  let pm, owner, other;

  beforeEach(async function () {
    [owner, other] = await ethers.getSigners();
    const Factory = await ethers.getContractFactory("PointMultiplier");
    pm = await Factory.deploy("ipfs://initial-uri");
  });

  // ── Constants ──────────────────────────────────────────────────────────────

  it("exposes correct constants", async function () {
    expect(await pm.BASE_DECIMALS()).to.equal(100);
    expect(await pm.STALE_BONUS()).to.equal(20);
    expect(await pm.CRITICAL_BONUS()).to.equal(50);
    expect(await pm.STALE_THRESHOLD()).to.equal(30);
  });

  // ── Metadata URI ───────────────────────────────────────────────────────────

  it("stores the initial metadata URI", async function () {
    expect(await pm.metadataURI()).to.equal("ipfs://initial-uri");
  });

  it("allows owner to update metadata URI", async function () {
    await expect(pm.setMetadataURI("ipfs://new-uri"))
      .to.emit(pm, "MetadataURIUpdated")
      .withArgs("ipfs://new-uri");
    expect(await pm.metadataURI()).to.equal("ipfs://new-uri");
  });

  it("reverts when non-owner updates metadata URI", async function () {
    await expect(
      pm.connect(other).setMetadataURI("ipfs://hack")
    ).to.be.revertedWith("Not owner");
  });

  // ── getMultiplier ──────────────────────────────────────────────────────────

  it("returns 1.00x for fresh, non-critical issue", async function () {
    expect(await pm.getMultiplier(0, false)).to.equal(100);
  });

  it("returns 1.20x for stale issue (daysOpen > 30)", async function () {
    expect(await pm.getMultiplier(31, false)).to.equal(120);
  });

  it("returns 1.50x for critical, fresh issue", async function () {
    expect(await pm.getMultiplier(0, true)).to.equal(150);
  });

  it("returns 1.70x for stale + critical issue", async function () {
    expect(await pm.getMultiplier(31, true)).to.equal(170);
  });

  it("does NOT apply stale bonus at exactly 30 days", async function () {
    expect(await pm.getMultiplier(30, false)).to.equal(100);
  });

  // ── calculateMultipliedPoints ──────────────────────────────────────────────

  it("returns base points unchanged at 1.00x", async function () {
    expect(await pm.calculateMultipliedPoints(200, 0, false)).to.equal(200);
  });

  it("scales correctly at 1.20x (stale)", async function () {
    // 200 * 120 / 100 = 240
    expect(await pm.calculateMultipliedPoints(200, 31, false)).to.equal(240);
  });

  it("scales correctly at 1.50x (critical)", async function () {
    // 200 * 150 / 100 = 300
    expect(await pm.calculateMultipliedPoints(200, 0, true)).to.equal(300);
  });

  it("scales correctly at 1.70x (stale + critical)", async function () {
    // 200 * 170 / 100 = 340
    expect(await pm.calculateMultipliedPoints(200, 31, true)).to.equal(340);
  });

  it("returns 0 for zero base points", async function () {
    expect(await pm.calculateMultipliedPoints(0, 31, true)).to.equal(0);
  });
});
