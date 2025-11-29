// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import "@openzeppelin/contracts/access/Ownable.sol";
import "@openzeppelin/contracts/utils/ReentrancyGuard.sol";

/**
 * @title USDCFaucet
 * @dev 테스트용 USDC를 지급하는 Faucet 컨트랙트
 */
contract USDCFaucet is Ownable, ReentrancyGuard {
    IERC20 public immutable usdc;

    // 1회 지급량 (기본: 100 USDC, 6 decimals)
    uint256 public dripAmount = 100 * 10 ** 6;

    // 쿨다운 시간 (기본: 24시간)
    uint256 public cooldownTime = 24 hours;

    // 유저별 마지막 청구 시간
    mapping(address => uint256) public lastClaimTime;

    event Drip(address indexed recipient, uint256 amount);
    event DripAmountUpdated(uint256 oldAmount, uint256 newAmount);
    event CooldownTimeUpdated(uint256 oldTime, uint256 newTime);
    event FaucetFunded(address indexed funder, uint256 amount);
    event FaucetDrained(address indexed owner, uint256 amount);

    constructor(address _usdc) Ownable(msg.sender) {
        require(_usdc != address(0), "Invalid USDC address");
        usdc = IERC20(_usdc);
    }

    /**
     * @dev USDC 청구
     */
    function claim() external nonReentrant {
        require(canClaim(msg.sender), "Cooldown not elapsed");
        require(usdc.balanceOf(address(this)) >= dripAmount, "Faucet empty");

        lastClaimTime[msg.sender] = block.timestamp;

        bool success = usdc.transfer(msg.sender, dripAmount);
        require(success, "Transfer failed");

        emit Drip(msg.sender, dripAmount);
    }

    /**
     * @dev 청구 가능 여부 확인
     * @param user 확인할 주소
     */
    function canClaim(address user) public view returns (bool) {
        return block.timestamp >= lastClaimTime[user] + cooldownTime;
    }

    /**
     * @dev 다음 청구까지 남은 시간
     * @param user 확인할 주소
     */
    function timeUntilNextClaim(address user) external view returns (uint256) {
        uint256 nextClaimTime = lastClaimTime[user] + cooldownTime;
        if (block.timestamp >= nextClaimTime) {
            return 0;
        }
        return nextClaimTime - block.timestamp;
    }

    /**
     * @dev Faucet 잔액 확인
     */
    function faucetBalance() external view returns (uint256) {
        return usdc.balanceOf(address(this));
    }

    // ===== Owner 전용 함수 =====

    /**
     * @dev 1회 지급량 설정
     * @param newAmount 새로운 지급량
     */
    function setDripAmount(uint256 newAmount) external onlyOwner {
        require(newAmount > 0, "Amount must be > 0");
        emit DripAmountUpdated(dripAmount, newAmount);
        dripAmount = newAmount;
    }

    /**
     * @dev 쿨다운 시간 설정
     * @param newCooldown 새로운 쿨다운 시간 (초 단위)
     */
    function setCooldownTime(uint256 newCooldown) external onlyOwner {
        emit CooldownTimeUpdated(cooldownTime, newCooldown);
        cooldownTime = newCooldown;
    }

    /**
     * @dev Faucet에 USDC 충전 (approve 필요)
     * @param amount 충전할 양
     */
    function fund(uint256 amount) external {
        require(amount > 0, "Amount must be > 0");
        bool success = usdc.transferFrom(msg.sender, address(this), amount);
        require(success, "Transfer failed");
        emit FaucetFunded(msg.sender, amount);
    }

    /**
     * @dev Faucet의 모든 USDC 회수 (owner만)
     */
    function drain() external onlyOwner {
        uint256 balance = usdc.balanceOf(address(this));
        require(balance > 0, "Nothing to drain");
        bool success = usdc.transfer(msg.sender, balance);
        require(success, "Transfer failed");
        emit FaucetDrained(msg.sender, balance);
    }

    /**
     * @dev 특정 양의 USDC 회수 (owner만)
     * @param amount 회수할 양
     */
    function withdraw(uint256 amount) external onlyOwner {
        require(amount > 0, "Amount must be > 0");
        require(usdc.balanceOf(address(this)) >= amount, "Insufficient balance");
        bool success = usdc.transfer(msg.sender, amount);
        require(success, "Transfer failed");
        emit FaucetDrained(msg.sender, amount);
    }
}
