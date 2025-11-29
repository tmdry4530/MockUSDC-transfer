require('dotenv').config();
const { ethers } = require('ethers');

// ERC20 ABI (transfer, balanceOf, decimals만 필요)
const ERC20_ABI = [
  'function transfer(address to, uint256 amount) returns (bool)',
  'function balanceOf(address account) view returns (uint256)',
  'function decimals() view returns (uint8)',
  'function symbol() view returns (string)'
];

// 환경변수 로드
const config = {
  rpcUrl: process.env.RPC_URL,
  chainId: parseInt(process.env.CHAIN_ID || '1'),
  senderPrivateKey: process.env.SENDER_PRIVATE_KEY,
  recipientAddresses: process.env.RECIPIENT_ADDRESSES?.split(',').map(addr => addr.trim()).filter(Boolean) || [],
  usdcContractAddress: process.env.USDC_CONTRACT_ADDRESS,
  ethAmount: process.env.ETH_AMOUNT ? parseFloat(process.env.ETH_AMOUNT) : null,
  usdcAmount: process.env.USDC_AMOUNT ? parseFloat(process.env.USDC_AMOUNT) : null,
  gasPriceGwei: process.env.GAS_PRICE_GWEI ? parseFloat(process.env.GAS_PRICE_GWEI) : null,
  gasLimitEth: parseInt(process.env.GAS_LIMIT_ETH || '21000'),
  gasLimitErc20: parseInt(process.env.GAS_LIMIT_ERC20 || '65000')
};

// 설정 검증
function validateConfig() {
  const errors = [];

  if (!config.rpcUrl) errors.push('RPC_URL이 설정되지 않았습니다.');
  if (!config.senderPrivateKey) errors.push('SENDER_PRIVATE_KEY가 설정되지 않았습니다.');
  if (config.recipientAddresses.length === 0) errors.push('RECIPIENT_ADDRESSES가 설정되지 않았습니다.');
  if (!config.usdcContractAddress) errors.push('USDC_CONTRACT_ADDRESS가 설정되지 않았습니다.');

  // 주소 형식 검증
  config.recipientAddresses.forEach((addr, i) => {
    if (!ethers.isAddress(addr)) {
      errors.push(`수신 주소 ${i + 1}이(가) 유효하지 않습니다: ${addr}`);
    }
  });

  if (!ethers.isAddress(config.usdcContractAddress)) {
    errors.push(`USDC 컨트랙트 주소가 유효하지 않습니다: ${config.usdcContractAddress}`);
  }

  if (errors.length > 0) {
    console.error('❌ 설정 오류:');
    errors.forEach(err => console.error(`  - ${err}`));
    process.exit(1);
  }
}

// 메인 함수
async function main() {
  console.log('🚀 토큰 균등 분배 스크립트 시작\n');

  // 설정 검증
  validateConfig();

  // 프로바이더 및 지갑 설정
  const provider = new ethers.JsonRpcProvider(config.rpcUrl);
  const wallet = new ethers.Wallet(config.senderPrivateKey, provider);
  const senderAddress = wallet.address;

  console.log(`📤 송신 지갑: ${senderAddress}`);
  console.log(`📥 수신 지갑 수: ${config.recipientAddresses.length}개\n`);

  // USDC 컨트랙트 인스턴스
  const usdcContract = new ethers.Contract(config.usdcContractAddress, ERC20_ABI, wallet);

  // 토큰 정보 조회
  const [usdcDecimals, usdcSymbol] = await Promise.all([
    usdcContract.decimals(),
    usdcContract.symbol()
  ]);

  // 잔액 조회
  const [ethBalance, usdcBalance] = await Promise.all([
    provider.getBalance(senderAddress),
    usdcContract.balanceOf(senderAddress)
  ]);

  console.log('💰 현재 잔액:');
  console.log(`  - ETH: ${ethers.formatEther(ethBalance)} ETH`);
  console.log(`  - ${usdcSymbol}: ${ethers.formatUnits(usdcBalance, usdcDecimals)} ${usdcSymbol}\n`);

  // 분배할 총량 계산
  const recipientCount = config.recipientAddresses.length;

  // 가스 비용 추정 (ETH 전송 + USDC 전송)
  const gasPrice = config.gasPriceGwei
    ? ethers.parseUnits(config.gasPriceGwei.toString(), 'gwei')
    : (await provider.getFeeData()).gasPrice;

  const ethTxGasCost = gasPrice * BigInt(config.gasLimitEth);
  const erc20TxGasCost = gasPrice * BigInt(config.gasLimitErc20);
  const totalGasCost = (ethTxGasCost + erc20TxGasCost) * BigInt(recipientCount);

  console.log(`⛽ 예상 총 가스 비용: ${ethers.formatEther(totalGasCost)} ETH\n`);

  // ETH 분배량 계산
  let totalEthToDistribute;
  if (config.ethAmount !== null) {
    totalEthToDistribute = ethers.parseEther(config.ethAmount.toString());
  } else {
    // 가스비를 제외한 전체 잔액 분배
    totalEthToDistribute = ethBalance - totalGasCost;
    if (totalEthToDistribute <= 0n) {
      console.error('❌ ETH 잔액이 가스비를 충당하기에 부족합니다.');
      process.exit(1);
    }
  }

  // USDC 분배량 계산
  let totalUsdcToDistribute;
  if (config.usdcAmount !== null) {
    totalUsdcToDistribute = ethers.parseUnits(config.usdcAmount.toString(), usdcDecimals);
  } else {
    totalUsdcToDistribute = usdcBalance;
  }

  // 지갑당 분배량
  const ethPerWallet = totalEthToDistribute / BigInt(recipientCount);
  const usdcPerWallet = totalUsdcToDistribute / BigInt(recipientCount);

  console.log('📊 분배 계획:');
  console.log(`  - ETH: 총 ${ethers.formatEther(totalEthToDistribute)} ETH → 지갑당 ${ethers.formatEther(ethPerWallet)} ETH`);
  console.log(`  - ${usdcSymbol}: 총 ${ethers.formatUnits(totalUsdcToDistribute, usdcDecimals)} → 지갑당 ${ethers.formatUnits(usdcPerWallet, usdcDecimals)}\n`);

  // 잔액 검증
  if (totalEthToDistribute + totalGasCost > ethBalance) {
    console.error('❌ ETH 잔액이 부족합니다.');
    process.exit(1);
  }

  if (totalUsdcToDistribute > usdcBalance) {
    console.error(`❌ ${usdcSymbol} 잔액이 부족합니다.`);
    process.exit(1);
  }

  // 분배 실행
  console.log('🔄 분배 시작...\n');

  const results = {
    eth: { success: 0, failed: 0 },
    usdc: { success: 0, failed: 0 }
  };

  for (let i = 0; i < recipientCount; i++) {
    const recipient = config.recipientAddresses[i];
    console.log(`[${i + 1}/${recipientCount}] ${recipient}`);

    // ETH 전송
    if (ethPerWallet > 0n) {
      try {
        const ethTx = await wallet.sendTransaction({
          to: recipient,
          value: ethPerWallet,
          gasLimit: config.gasLimitEth
        });
        console.log(`  ✅ ETH 전송: ${ethers.formatEther(ethPerWallet)} ETH (tx: ${ethTx.hash})`);
        await ethTx.wait();
        results.eth.success++;
      } catch (error) {
        console.log(`  ❌ ETH 전송 실패: ${error.message}`);
        results.eth.failed++;
      }
    }

    // USDC 전송
    if (usdcPerWallet > 0n) {
      try {
        const usdcTx = await usdcContract.transfer(recipient, usdcPerWallet, {
          gasLimit: config.gasLimitErc20
        });
        console.log(`  ✅ ${usdcSymbol} 전송: ${ethers.formatUnits(usdcPerWallet, usdcDecimals)} (tx: ${usdcTx.hash})`);
        await usdcTx.wait();
        results.usdc.success++;
      } catch (error) {
        console.log(`  ❌ ${usdcSymbol} 전송 실패: ${error.message}`);
        results.usdc.failed++;
      }
    }

    console.log('');
  }

  // 결과 요약
  console.log('📋 분배 완료!');
  console.log(`  - ETH: ${results.eth.success}건 성공, ${results.eth.failed}건 실패`);
  console.log(`  - ${usdcSymbol}: ${results.usdc.success}건 성공, ${results.usdc.failed}건 실패`);

  // 최종 잔액
  const [finalEthBalance, finalUsdcBalance] = await Promise.all([
    provider.getBalance(senderAddress),
    usdcContract.balanceOf(senderAddress)
  ]);

  console.log('\n💰 최종 잔액:');
  console.log(`  - ETH: ${ethers.formatEther(finalEthBalance)} ETH`);
  console.log(`  - ${usdcSymbol}: ${ethers.formatUnits(finalUsdcBalance, usdcDecimals)} ${usdcSymbol}`);
}

// 실행
main().catch((error) => {
  console.error('❌ 오류 발생:', error);
  process.exit(1);
});
