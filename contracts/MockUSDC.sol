// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import "@openzeppelin/contracts/token/ERC20/ERC20.sol";
import "@openzeppelin/contracts/access/Ownable.sol";

/**
 * @title MockUSDC
 * @dev 테스트용 USDC 토큰 컨트랙트
 * 실제 USDC와 동일하게 6 decimals 사용
 */
contract MockUSDC is ERC20, Ownable {
    uint8 private constant DECIMALS = 6;

    constructor() ERC20("Mock USD Coin", "USDC") Ownable(msg.sender) {
        // 초기 발행량: 1,000,000 USDC
        _mint(msg.sender, 1_000_000 * 10 ** DECIMALS);
    }

    function decimals() public pure override returns (uint8) {
        return DECIMALS;
    }

    /**
     * @dev 토큰 추가 발행 (owner만 가능)
     * @param to 받을 주소
     * @param amount 발행량 (decimals 포함)
     */
    function mint(address to, uint256 amount) external onlyOwner {
        _mint(to, amount);
    }

    /**
     * @dev 토큰 소각
     * @param amount 소각량 (decimals 포함)
     */
    function burn(uint256 amount) external {
        _burn(msg.sender, amount);
    }
}
