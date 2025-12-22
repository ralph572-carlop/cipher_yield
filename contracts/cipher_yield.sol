pragma solidity ^0.8.24;

import { FHE, euint32, externalEuint32 } from "@fhevm/solidity/lib/FHE.sol";
import { ZamaEthereumConfig } from "@fhevm/solidity/config/ZamaConfig.sol";

contract PrivateYieldGuard is ZamaEthereumConfig {
    
    struct StrategyData {
        string name;                    
        euint32 encryptedValue;        
        uint256 publicValue1;          
        uint256 publicValue2;          
        string description;            
        address creator;               
        uint256 timestamp;             
        uint32 decryptedValue; 
        bool isVerified; 
    }
    

    mapping(string => StrategyData) public strategyData;
    
    string[] public strategyIds;
    
    event StrategyDataCreated(string indexed strategyId, address indexed creator);
    event DecryptionVerified(string indexed strategyId, uint32 decryptedValue);
    
    constructor() ZamaEthereumConfig() {
    }
    
    function createStrategyData(
        string calldata strategyId,
        string calldata name,
        externalEuint32 encryptedValue,
        bytes calldata inputProof,
        uint256 publicValue1,
        uint256 publicValue2,
        string calldata description
    ) external {
        require(bytes(strategyData[strategyId].name).length == 0, "Strategy data already exists");
        
        require(FHE.isInitialized(FHE.fromExternal(encryptedValue, inputProof)), "Invalid encrypted input");
        
        strategyData[strategyId] = StrategyData({
            name: name,
            encryptedValue: FHE.fromExternal(encryptedValue, inputProof),
            publicValue1: publicValue1,
            publicValue2: publicValue2,
            description: description,
            creator: msg.sender,
            timestamp: block.timestamp,
            decryptedValue: 0,
            isVerified: false
        });
        
        FHE.allowThis(strategyData[strategyId].encryptedValue);
        
        FHE.makePubliclyDecryptable(strategyData[strategyId].encryptedValue);
        
        strategyIds.push(strategyId);
        
        emit StrategyDataCreated(strategyId, msg.sender);
    }
    
    function verifyDecryption(
        string calldata strategyId, 
        bytes memory abiEncodedClearValue,
        bytes memory decryptionProof
    ) external {
        require(bytes(strategyData[strategyId].name).length > 0, "Strategy data does not exist");
        require(!strategyData[strategyId].isVerified, "Data already verified");
        
        bytes32[] memory cts = new bytes32[](1);
        cts[0] = FHE.toBytes32(strategyData[strategyId].encryptedValue);
        
        FHE.checkSignatures(cts, abiEncodedClearValue, decryptionProof);
        
        uint32 decodedValue = abi.decode(abiEncodedClearValue, (uint32));
        
        strategyData[strategyId].decryptedValue = decodedValue;
        strategyData[strategyId].isVerified = true;
        
        emit DecryptionVerified(strategyId, decodedValue);
    }
    
    function getEncryptedValue(string calldata strategyId) external view returns (euint32) {
        require(bytes(strategyData[strategyId].name).length > 0, "Strategy data does not exist");
        return strategyData[strategyId].encryptedValue;
    }
    
    function getStrategyData(string calldata strategyId) external view returns (
        string memory name,
        uint256 publicValue1,
        uint256 publicValue2,
        string memory description,
        address creator,
        uint256 timestamp,
        bool isVerified,
        uint32 decryptedValue
    ) {
        require(bytes(strategyData[strategyId].name).length > 0, "Strategy data does not exist");
        StrategyData storage data = strategyData[strategyId];
        
        return (
            data.name,
            data.publicValue1,
            data.publicValue2,
            data.description,
            data.creator,
            data.timestamp,
            data.isVerified,
            data.decryptedValue
        );
    }
    
    function getAllStrategyIds() external view returns (string[] memory) {
        return strategyIds;
    }
    
    function isAvailable() public pure returns (bool) {
        return true;
    }
}