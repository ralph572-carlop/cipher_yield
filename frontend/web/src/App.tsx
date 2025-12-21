import { ConnectButton } from '@rainbow-me/rainbowkit';
import '@rainbow-me/rainbowkit/styles.css';
import React, { useEffect, useState } from "react";
import { getContractReadOnly, getContractWithSigner } from "./components/useContract";
import "./App.css";
import { useAccount } from 'wagmi';
import { useFhevm, useEncrypt, useDecrypt } from '../fhevm-sdk/src';

interface YieldStrategy {
  id: string;
  name: string;
  encryptedValue: string;
  publicValue1: number;
  publicValue2: number;
  description: string;
  timestamp: number;
  creator: string;
  isVerified: boolean;
  decryptedValue: number;
  category: string;
  apy: number;
  risk: number;
}

const App: React.FC = () => {
  const { address, isConnected } = useAccount();
  const [loading, setLoading] = useState(true);
  const [strategies, setStrategies] = useState<YieldStrategy[]>([]);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [creatingStrategy, setCreatingStrategy] = useState(false);
  const [transactionStatus, setTransactionStatus] = useState<{ visible: boolean; status: "pending" | "success" | "error"; message: string; }>({ 
    visible: false, 
    status: "pending", 
    message: "" 
  });
  const [newStrategyData, setNewStrategyData] = useState({ 
    name: "", 
    encryptedValue: "", 
    publicValue1: 0, 
    description: "",
    category: "DeFi/Strategy",
    apy: 0,
    risk: 0
  });
  const [selectedStrategy, setSelectedStrategy] = useState<YieldStrategy | null>(null);
  const [isDecrypting, setIsDecrypting] = useState(false);
  const [contractAddress, setContractAddress] = useState("");
  const [fhevmInitializing, setFhevmInitializing] = useState(false);
  const [showConnectPrompt, setShowConnectPrompt] = useState(false);
  const [currentPage, setCurrentPage] = useState(1);
  const [searchTerm, setSearchTerm] = useState("");
  const [userHistory, setUserHistory] = useState<string[]>([]);
  const [stats, setStats] = useState({
    totalStrategies: 0,
    verifiedStrategies: 0,
    averageAPY: 0,
    totalValue: 0
  });

  const itemsPerPage = 6;

  const { status, initialize, isInitialized } = useFhevm();
  const { encrypt, isEncrypting} = useEncrypt();
  const { verifyDecryption, isDecrypting: fheIsDecrypting } = useDecrypt();

  useEffect(() => {
    const initFhevmAfterConnection = async () => {
      if (!isConnected) {
        return;
      }
      
      if (isInitialized) {
        return;
      }
      
      if (fhevmInitializing) {
        return;
      }
      
      try {
        setFhevmInitializing(true);
        await initialize();
      } catch (error) {
        console.error('Failed to initialize FHEVM:', error);
        setTransactionStatus({ 
          visible: true, 
          status: "error", 
          message: "FHEVM initialization failed" 
        });
        setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      } finally {
        setFhevmInitializing(false);
      }
    };

    initFhevmAfterConnection();
  }, [isConnected, isInitialized, initialize, fhevmInitializing]);

  useEffect(() => {
    const loadDataAndContract = async () => {
      try {
        await loadData();
        if (isConnected) {
          const contract = await getContractReadOnly();
          if (contract) setContractAddress(await contract.getAddress());
        }
      } catch (error) {
        console.error('Failed to load data:', error);
      } finally {
        setLoading(false);
      }
    };

    loadDataAndContract();
  }, [isConnected]);

  const loadData = async () => {
    setIsRefreshing(true);
    try {
      const contract = await getContractReadOnly();
      if (!contract) {
        console.warn('No contract available');
        setStrategies([]);
        updateStats([]);
        return;
      }
      
      await contract.isAvailable();
      
      const businessIds = await contract.getAllBusinessIds();
      const strategiesList: YieldStrategy[] = [];
      
      for (const businessId of businessIds) {
        try {
          const businessData = await contract.getBusinessData(businessId);
          strategiesList.push({
            id: businessId,
            name: businessData.name,
            encryptedValue: businessId,
            publicValue1: Number(businessData.publicValue1) || 0,
            publicValue2: Number(businessData.publicValue2) || 0,
            description: businessData.description,
            timestamp: Number(businessData.timestamp),
            creator: businessData.creator,
            isVerified: businessData.isVerified,
            decryptedValue: Number(businessData.decryptedValue) || 0,
            category: "DeFi/Strategy",
            apy: Number(businessData.publicValue1) || 0,
            risk: Number(businessData.publicValue2) || 0
          });
        } catch (e) {
          console.error('Error loading business data:', e);
        }
      }
      
      setStrategies(strategiesList);
      updateStats(strategiesList);
    } catch (e) {
      console.error('Failed to load data from blockchain:', e);
      setTransactionStatus({ 
        visible: true, 
        status: "error", 
        message: "Failed to load data" 
      });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      setStrategies([]);
      updateStats([]);
    } finally { 
      setIsRefreshing(false); 
    }
  };

  const updateStats = (data: YieldStrategy[]) => {
    const total = data.length;
    const verified = data.filter(s => s.isVerified).length;
    const avgAPY = total > 0 ? data.reduce((sum, s) => sum + s.apy, 0) / total : 0;
    const totalValue = data.reduce((sum, s) => sum + (s.decryptedValue || 0), 0);
    
    setStats({
      totalStrategies: total,
      verifiedStrategies: verified,
      averageAPY: avgAPY,
      totalValue: totalValue
    });
  };

  const handleCreateClick = () => {
    if (!isConnected) {
      setShowConnectPrompt(true);
      setTransactionStatus({ 
        visible: true, 
        status: "error", 
        message: "Connect wallet to create" 
      });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return;
    }
    
    if (!isInitialized || fhevmInitializing) {
      setTransactionStatus({ 
        visible: true, 
        status: "error", 
        message: "FHEVM initializing" 
      });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return;
    }
    
    setShowCreateModal(true);
  };

  const createStrategy = async () => {
    if (!isConnected || !address) { 
      setTransactionStatus({ visible: true, status: "error", message: "Connect wallet first" });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return; 
    }
    
    if (!isInitialized) {
      setTransactionStatus({ 
        visible: true, 
        status: "error", 
        message: "FHEVM not initialized" 
      });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return;
    }
    
    setCreatingStrategy(true);
    setTransactionStatus({ visible: true, status: "pending", message: "Creating strategy with FHE" });
    
    try {
      const contract = await getContractWithSigner();
      if (!contract) throw new Error("Contract error");
      
      const encryptedValue = parseInt(newStrategyData.encryptedValue) || 0;
      const businessId = `strategy-${Date.now()}`;
      
      const encryptedResult = await encrypt(contractAddress, address, encryptedValue);
      
      const tx = await contract.createBusinessData(
        businessId,
        newStrategyData.name,
        encryptedResult.encryptedData,
        encryptedResult.proof,
        newStrategyData.apy,
        newStrategyData.risk,
        newStrategyData.description
      );
      
      setTransactionStatus({ visible: true, status: "pending", message: "Waiting for confirmation" });
      await tx.wait();
      
      setUserHistory(prev => [...prev, `Created strategy: ${newStrategyData.name}`]);
      setTransactionStatus({ visible: true, status: "success", message: "Strategy created" });
      setTimeout(() => {
        setTransactionStatus({ visible: false, status: "pending", message: "" });
      }, 2000);
      
      await loadData();
      setShowCreateModal(false);
      setNewStrategyData({ 
        name: "", 
        encryptedValue: "", 
        publicValue1: 0, 
        description: "",
        category: "DeFi/Strategy",
        apy: 0,
        risk: 0
      });
    } catch (e: any) {
      const errorMessage = e.message?.includes("user rejected transaction") 
        ? "Transaction rejected" 
        : "Submission failed: " + (e.message || "Unknown error");
      setTransactionStatus({ visible: true, status: "error", message: errorMessage });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
    } finally { 
      setCreatingStrategy(false); 
    }
  };

  const handleDecryptClick = async (strategyId: string) => {
    if (!isConnected) {
      setShowConnectPrompt(true);
      setTransactionStatus({ 
        visible: true, 
        status: "error", 
        message: "Connect wallet to decrypt" 
      });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return null;
    }
    
    if (!isInitialized) {
      setTransactionStatus({ 
        visible: true, 
        status: "error", 
        message: "FHEVM not initialized" 
      });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return null;
    }
    
    return await decryptData(strategyId);
  };

  const decryptData = async (strategyId: string): Promise<number | null> => {
    if (!isConnected || !address) { 
      setTransactionStatus({ visible: true, status: "error", message: "Connect wallet first" });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return null; 
    }
    
    setIsDecrypting(true);
    try {
      const contractRead = await getContractReadOnly();
      if (!contractRead) return null;
      
      const businessData = await contractRead.getBusinessData(strategyId);
      if (businessData.isVerified) {
        const storedValue = Number(businessData.decryptedValue) || 0;
        
        setTransactionStatus({ 
          visible: true, 
          status: "success", 
          message: "Data verified" 
        });
        setTimeout(() => {
          setTransactionStatus({ visible: false, status: "pending", message: "" });
        }, 2000);
        
        setUserHistory(prev => [...prev, `Decrypted strategy: ${strategyId} - Value: ${storedValue}`]);
        return storedValue;
      }
      
      const contractWrite = await getContractWithSigner();
      if (!contractWrite) return null;
      
      const encryptedValueHandle = await contractRead.getEncryptedValue(strategyId);
      
      const result = await verifyDecryption(
        [encryptedValueHandle],
        contractAddress,
        (abiEncodedClearValues: string, decryptionProof: string) => 
          contractWrite.verifyDecryption(strategyId, abiEncodedClearValues, decryptionProof)
      );
      
      setTransactionStatus({ visible: true, status: "pending", message: "Verifying decryption" });
      
      const clearValue = result.decryptionResult.clearValues[encryptedValueHandle];
      
      await loadData();
      
      setUserHistory(prev => [...prev, `Decrypted and verified: ${strategyId} - Value: ${clearValue}`]);
      setTransactionStatus({ visible: true, status: "success", message: "Decryption successful" });
      setTimeout(() => {
        setTransactionStatus({ visible: false, status: "pending", message: "" });
      }, 2000);
      
      return Number(clearValue);
      
    } catch (e: any) { 
      if (e.message?.includes("Data already verified")) {
        setTransactionStatus({ 
          visible: true, 
          status: "success", 
          message: "Data verified" 
        });
        setTimeout(() => {
          setTransactionStatus({ visible: false, status: "pending", message: "" });
        }, 2000);
        
        await loadData();
        return null;
      }
      
      setTransactionStatus({ 
        visible: true, 
        status: "error", 
        message: "Decryption failed" 
      });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return null; 
    } finally { 
      setIsDecrypting(false); 
    }
  };

  const filteredStrategies = strategies.filter(strategy => 
    strategy.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
    strategy.description.toLowerCase().includes(searchTerm.toLowerCase()) ||
    strategy.category.toLowerCase().includes(searchTerm.toLowerCase())
  );

  const paginatedStrategies = filteredStrategies.slice(
    (currentPage - 1) * itemsPerPage,
    currentPage * itemsPerPage
  );

  const totalPages = Math.ceil(filteredStrategies.length / itemsPerPage);

  if (loading) return (
    <div className="loading-screen">
      <div className="spinner"></div>
      <p>Loading Yield Guard</p>
    </div>
  );

  return (
    <div className="app-container">
      <header className="app-header">
        <div className="logo-section">
          <div className="logo-glow"></div>
          <h1>Private Yield Guard</h1>
          <span className="tagline">FHE Protected Yield Strategies</span>
        </div>
        
        <div className="header-actions">
          <div className="search-container">
            <input
              type="text"
              placeholder="Search strategies..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="search-input"
            />
          </div>
          <button 
            onClick={handleCreateClick} 
            className={`create-btn ${!isConnected || !isInitialized ? 'disabled' : ''}`}
          >
            + New Strategy
          </button>
          <div className="wallet-connect-wrapper">
            <ConnectButton accountStatus="address" chainStatus="icon" showBalance={false}/>
          </div>
        </div>
      </header>

      {!isConnected && (
        <div className="connection-banner">
          <div className="banner-content">
            <span className="banner-icon">🛡️</span>
            <div className="banner-text">
              <strong>Connect Wallet</strong> to enable FHE encryption
            </div>
          </div>
        </div>
      )}

      <div className="main-content">
        <div className="stats-grid">
          <div className="stat-card">
            <div className="stat-icon">📊</div>
            <div className="stat-content">
              <h3>Total Strategies</h3>
              <div className="stat-value">{stats.totalStrategies}</div>
            </div>
          </div>
          
          <div className="stat-card">
            <div className="stat-icon">🔐</div>
            <div className="stat-content">
              <h3>Verified Data</h3>
              <div className="stat-value">{stats.verifiedStrategies}</div>
            </div>
          </div>
          
          <div className="stat-card">
            <div className="stat-icon">📈</div>
            <div className="stat-content">
              <h3>Avg APY</h3>
              <div className="stat-value">{stats.averageAPY.toFixed(1)}%</div>
            </div>
          </div>
          
          <div className="stat-card">
            <div className="stat-icon">💰</div>
            <div className="stat-content">
              <h3>Total Value</h3>
              <div className="stat-value">{stats.totalValue}</div>
            </div>
          </div>
        </div>

        <div className="content-split">
          <div className="strategy-list-section">
            <div className="section-header">
              <h2>Yield Strategies</h2>
              <div className="header-actions">
                <button 
                  onClick={loadData} 
                  className="refresh-btn" 
                  disabled={isRefreshing}
                >
                  {isRefreshing ? "Refreshing..." : "Refresh"}
                </button>
              </div>
            </div>
            
            <div className="strategy-grid">
              {paginatedStrategies.length === 0 ? (
                <div className="no-strategies">
                  <p>No strategies found</p>
                  <button 
                    className="create-btn"
                    onClick={handleCreateClick}
                  >
                    Create First Strategy
                  </button>
                </div>
              ) : paginatedStrategies.map((strategy) => (
                <div 
                  className={`strategy-card ${selectedStrategy?.id === strategy.id ? "selected" : ""} ${strategy.isVerified ? "verified" : ""}`} 
                  key={strategy.id}
                  onClick={() => setSelectedStrategy(strategy)}
                >
                  <div className="card-header">
                    <div className="card-category">{strategy.category}</div>
                    <div className={`card-status ${strategy.isVerified ? "verified" : "unverified"}`}>
                      {strategy.isVerified ? "Verified" : "Encrypted"}
                    </div>
                  </div>
                  
                  <div className="card-title">{strategy.name}</div>
                  
                  <div className="card-stats">
                    <div className="stat-item">
                      <span className="stat-label">APY</span>
                      <span className="stat-value">{strategy.apy}%</span>
                    </div>
                    <div className="stat-item">
                      <span className="stat-label">Risk</span>
                      <span className="stat-value">{strategy.risk}/10</span>
                    </div>
                  </div>
                  
                  <div className="card-description">{strategy.description.substring(0, 100)}...</div>
                  
                  <div className="card-footer">
                    <div className="creator">By: {strategy.creator.substring(0, 6)}...{strategy.creator.substring(38)}</div>
                    <div className="timestamp">
                      {new Date(strategy.timestamp * 1000).toLocaleDateString()}
                    </div>
                  </div>
                  
                  {strategy.isVerified && strategy.decryptedValue > 0 && (
                    <div className="verified-value">
                      <span className="value-label">Value:</span>
                      <span className="value-amount">{strategy.decryptedValue}</span>
                    </div>
                  )}
                </div>
              ))}
            </div>
            
            {totalPages > 1 && (
              <div className="pagination">
                <button 
                  onClick={() => setCurrentPage(prev => Math.max(1, prev - 1))}
                  disabled={currentPage === 1}
                  className="page-btn"
                >
                  Previous
                </button>
                <span className="page-info">Page {currentPage} of {totalPages}</span>
                <button 
                  onClick={() => setCurrentPage(prev => Math.min(totalPages, prev + 1))}
                  disabled={currentPage === totalPages}
                  className="page-btn"
                >
                  Next
                </button>
              </div>
            )}
          </div>
          
          <div className="right-sidebar">
            <div className="sidebar-section">
              <h3>User History</h3>
              <div className="history-list">
                {userHistory.slice(-5).reverse().map((entry, index) => (
                  <div key={index} className="history-item">
                    <div className="history-time">{new Date().toLocaleTimeString()}</div>
                    <div className="history-action">{entry}</div>
                  </div>
                ))}
                {userHistory.length === 0 && (
                  <div className="no-history">No history yet</div>
                )}
              </div>
            </div>
            
            <div className="sidebar-section">
              <h3>FHE Process</h3>
              <div className="fhe-process">
                <div className="process-step">
                  <div className="step-number">1</div>
                  <div className="step-content">Encrypt Data</div>
                </div>
                <div className="process-step">
                  <div className="step-number">2</div>
                  <div className="step-content">Store On-chain</div>
                </div>
                <div className="process-step">
                  <div className="step-number">3</div>
                  <div className="step-content">Offline Decrypt</div>
                </div>
                <div className="process-step">
                  <div className="step-number">4</div>
                  <div className="step-content">Verify Proof</div>
                </div>
              </div>
            </div>
            
            <div className="sidebar-section">
              <h3>Compliance Status</h3>
              <div className="compliance-status">
                <div className="status-item">
                  <div className="status-label">Data Privacy</div>
                  <div className="status-indicator active"></div>
                </div>
                <div className="status-item">
                  <div className="status-label">FHE Encryption</div>
                  <div className="status-indicator active"></div>
                </div>
                <div className="status-item">
                  <div className="status-label">On-chain Proof</div>
                  <div className="status-indicator pending"></div>
                </div>
                <div className="status-item">
                  <div className="status-label">Audit Trail</div>
                  <div className="status-indicator active"></div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
      
      {showCreateModal && (
        <ModalCreateStrategy 
          onSubmit={createStrategy} 
          onClose={() => setShowCreateModal(false)} 
          creating={creatingStrategy} 
          strategyData={newStrategyData} 
          setStrategyData={setNewStrategyData}
          isEncrypting={isEncrypting}
        />
      )}
      
      {selectedStrategy && (
        <StrategyDetailModal 
          strategy={selectedStrategy} 
          onClose={() => { 
            setSelectedStrategy(null);
          }} 
          isDecrypting={isDecrypting || fheIsDecrypting} 
          decryptData={() => handleDecryptClick(selectedStrategy.id)}
          isConnected={isConnected}
          isFhevmInitialized={isInitialized && !fhevmInitializing}
        />
      )}
      
      {transactionStatus.visible && (
        <div className="transaction-modal">
          <div className="transaction-content">
            <div className={`transaction-icon ${transactionStatus.status}`}>
              {transactionStatus.status === "pending" && <div className="spinner"></div>}
              {transactionStatus.status === "success" && <div className="success-icon">✓</div>}
              {transactionStatus.status === "error" && <div className="error-icon">✗</div>}
            </div>
            <div className="transaction-message">{transactionStatus.message}</div>
          </div>
        </div>
      )}
    </div>
  );
};

const ModalCreateStrategy: React.FC<{
  onSubmit: () => void; 
  onClose: () => void; 
  creating: boolean;
  strategyData: any;
  setStrategyData: (data: any) => void;
  isEncrypting: boolean;
}> = ({ onSubmit, onClose, creating, strategyData, setStrategyData, isEncrypting }) => {
  const handleChange = (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => {
    const { name, value } = e.target;
    if (name === 'apy' || name === 'risk' || name === 'encryptedValue') {
      const intValue = value.replace(/[^\d]/g, '');
      setStrategyData({ ...strategyData, [name]: intValue });
    } else {
      setStrategyData({ ...strategyData, [name]: value });
    }
  };

  return (
    <div className="modal-overlay">
      <div className="create-strategy-modal">
        <div className="modal-header">
          <h2>New Yield Strategy</h2>
          <button onClick={onClose} className="close-modal">&times;</button>
        </div>
        
        <div className="modal-body">
          <div className="fhe-notice">
            <strong>FHE Encryption</strong>
            <p>Yield data encrypted with FHE (Integer only)</p>
          </div>
          
          <div className="form-group">
            <label>Strategy Name *</label>
            <input 
              type="text" 
              name="name" 
              value={strategyData.name} 
              onChange={handleChange} 
              placeholder="Enter strategy name..." 
            />
          </div>
          
          <div className="form-group">
            <label>Yield Value (Integer) *</label>
            <input 
              type="number" 
              name="encryptedValue" 
              value={strategyData.encryptedValue} 
              onChange={handleChange} 
              placeholder="Enter yield value..." 
              step="1"
              min="0"
            />
            <div className="data-type-label">FHE Encrypted</div>
          </div>
          
          <div className="form-row">
            <div className="form-group">
              <label>APY (%) *</label>
              <input 
                type="number" 
                min="0" 
                max="1000" 
                name="apy" 
                value={strategyData.apy} 
                onChange={handleChange} 
                placeholder="APY..." 
              />
              <div className="data-type-label">Public Data</div>
            </div>
            
            <div className="form-group">
              <label>Risk (1-10) *</label>
              <input 
                type="number" 
                min="1" 
                max="10" 
                name="risk" 
                value={strategyData.risk} 
                onChange={handleChange} 
                placeholder="Risk..." 
              />
              <div className="data-type-label">Public Data</div>
            </div>
          </div>
          
          <div className="form-group">
            <label>Description *</label>
            <textarea 
              name="description" 
              value={strategyData.description} 
              onChange={handleChange} 
              placeholder="Enter strategy description..." 
              rows={3}
            />
          </div>
          
          <div className="form-group">
            <label>Category</label>
            <select 
              name="category" 
              value={strategyData.category} 
              onChange={handleChange}
            >
              <option value="DeFi/Strategy">DeFi/Strategy</option>
              <option value="Liquidity">Liquidity</option>
              <option value="Staking">Staking</option>
              <option value="Yield">Yield Farming</option>
            </select>
          </div>
        </div>
        
        <div className="modal-footer">
          <button onClick={onClose} className="cancel-btn">Cancel</button>
          <button 
            onClick={onSubmit} 
            disabled={creating || isEncrypting || !strategyData.name || !strategyData.encryptedValue || !strategyData.description} 
            className="submit-btn"
          >
            {creating || isEncrypting ? "Encrypting..." : "Create Strategy"}
          </button>
        </div>
      </div>
    </div>
  );
};

const StrategyDetailModal: React.FC<{
  strategy: YieldStrategy;
  onClose: () => void;
  isDecrypting: boolean;
  decryptData: () => Promise<number | null>;
  isConnected: boolean;
  isFhevmInitialized: boolean;
}> = ({ strategy, onClose, isDecrypting, decryptData, isConnected, isFhevmInitialized }) => {
  const handleDecrypt = async () => {
    if (!isConnected) {
      return;
    }
    
    if (!isFhevmInitialized) {
      return;
    }
    
    await decryptData();
  };

  return (
    <div className="modal-overlay">
      <div className="strategy-detail-modal">
        <div className="modal-header">
          <h2>Strategy Details</h2>
          <button onClick={onClose} className="close-modal">&times;</button>
        </div>
        
        <div className="modal-body">
          <div className="strategy-info">
            <div className="info-row">
              <span>Strategy Name:</span>
              <strong>{strategy.name}</strong>
            </div>
            <div className="info-row">
              <span>Creator:</span>
              <strong>{strategy.creator.substring(0, 6)}...{strategy.creator.substring(38)}</strong>
            </div>
            <div className="info-row">
              <span>Created:</span>
              <strong>{new Date(strategy.timestamp * 1000).toLocaleDateString()}</strong>
            </div>
            <div className="info-row">
              <span>Category:</span>
              <strong>{strategy.category}</strong>
            </div>
            <div className="info-row">
              <span>APY:</span>
              <strong>{strategy.apy}%</strong>
            </div>
            <div className="info-row">
              <span>Risk Level:</span>
              <strong>{strategy.risk}/10</strong>
            </div>
          </div>
          
          <div className="data-section">
            <h3>Encrypted Yield Data</h3>
            
            <div className="data-display">
              <div className="data-label">Yield Value:</div>
              <div className="data-value">
                {strategy.isVerified && strategy.decryptedValue ? 
                  `${strategy.decryptedValue} (Verified)` : 
                  "🔒 FHE Encrypted"
                }
              </div>
              {!isConnected ? (
                <button 
                  className="decrypt-btn disabled"
                  title="Connect wallet to decrypt"
                >
                  Connect to Decrypt
                </button>
              ) : !isFhevmInitialized ? (
                <button 
                  className="decrypt-btn disabled"
                  title="FHEVM initializing"
                >
                  Initializing...
                </button>
              ) : (
                <button 
                  className={`decrypt-btn ${strategy.isVerified ? 'decrypted' : ''}`}
                  onClick={handleDecrypt} 
                  disabled={isDecrypting || strategy.isVerified}
                >
                  {isDecrypting ? "Decrypting..." : strategy.isVerified ? "Verified" : "Decrypt"}
                </button>
              )}
            </div>
            
            <div className="fhe-info">
              <div className="fhe-icon">🔐</div>
              <div>
                <strong>FHE Protection</strong>
                <p>Data encrypted on-chain using FHE. Decryption requires off-chain computation and on-chain verification.</p>
              </div>
            </div>
          </div>
          
          <div className="description-section">
            <h3>Description</h3>
            <p>{strategy.description}</p>
          </div>
        </div>
        
        <div className="modal-footer">
          <button onClick={onClose} className="close-btn">Close</button>
          {!strategy.isVerified && isConnected && isFhevmInitialized && (
            <button 
              onClick={handleDecrypt} 
              disabled={isDecrypting}
              className="verify-btn"
            >
              {isDecrypting ? "Decrypting..." : "Verify on-chain"}
            </button>
          )}
        </div>
      </div>
    </div>
  );
};

export default App;