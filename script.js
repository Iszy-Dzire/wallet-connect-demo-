/* =========================
   CONFIG: replace addresses if needed
   ========================= */
const CONFIG = {
  // TESTNET recipient addresses you gave
  recipientEVM: "0xdC1BCcFe4bbAF2e48E4c5378C3F7A6B286625955", // Sepolia
  recipientSOL: "Am32Hj6xtEunZ5NkVLEZJ25Fsf7QS8k8k26k6wbnmpKo", // Solana Devnet
  recipientTON: "0QDgXwy-iQa_fTIOytNE5B4IoDhBXlWJyWpfV9TA5GjbilZD" // TON testnet
};

/* ======== UI elements ======== */
const chainSelect = document.getElementById("chainSelect");
const connectBtn = document.getElementById("connectBtn");
const fundBtn = document.getElementById("fundBtn");
const accountP = document.getElementById("account");
const statusP = document.getElementById("status");

/* ======== EVM (Web3Modal + Ethers) setup ======== */
let web3Modal;           // Web3Modal instance
let evmProvider;         // raw provider from Web3Modal
let ethersProvider;      // ethers provider
let evmSigner;           // signer

// Infura id used for WalletConnect (public/testing). Replace if you have one.
const INFURA_ID = "f57d3fbb8f0b48c890f7a061e3ab9e6e";

// Provider options for Web3Modal
const providerOptions = {
  walletconnect: {
    package: window.WalletConnectProvider.default,
    options: {
      infuraId: INFURA_ID
    }
  }
};

// Init Web3Modal
function initWeb3Modal(){
  try{
    web3Modal = new window.Web3Modal.default({
      cacheProvider: true,
      providerOptions
    });
  }catch(e){
    console.warn("Web3Modal init issue:", e);
  }
}

/* ======== Solana setup helpers ======== */
const solanaWeb3 = window.solanaWeb3 || window.solanaWeb3 || null; // from CDN
// use solanaWeb3.Connection and solanaWeb3.SystemProgram, etc.

/* ======== TON (TonConnect) setup ======== */
const TonConnect = window.TonConnect || window.tonconnect || window.tonconnectSDK || null;
// TonConnect may be available as window.TonConnect from CDN above
let tonConnector = null;

/* ======== State ======== */
let connectedChain = "evm"; // default selection
let connectedAccount = null;

/* ======== Helpers ======== */
function setStatus(txt, color){
  statusP.textContent = txt || "";
  statusP.style.color = color || "";
}

function setAccount(text){
  accountP.textContent = text || "";
}

/* ======== Chain selection handling ======== */
chainSelect.addEventListener("change", (e)=>{
  connectedChain = e.target.value;
  setStatus("");
  setAccount("");
  fundBtn.disabled = true;
  // If user changes chain and previously cached provider belongs to evm, avoid auto reconnect confusion.
});

/* ======== Connect button behavior ======== */
connectBtn.addEventListener("click", async ()=>{
  setStatus("Connecting...", "yellow");
  try{
    if(connectedChain === "evm"){
      await connectEVM();
    }else if(connectedChain === "solana"){
      await connectSolana();
    }else if(connectedChain === "ton"){
      await connectTON();
    } else {
      throw new Error("Unknown chain selection");
    }
  }catch(err){
    console.error(err);
    setStatus("Connection failed: " + (err.message || err), "red");
  }
});

/* ======== Fund button behavior ======== */
fundBtn.addEventListener("click", async ()=>{
  setStatus("Preparing transaction...", "yellow");
  try{
    if(connectedChain === "evm"){
      await sendEVM();
    }else if(connectedChain === "solana"){
      await sendSolana();
    }else if(connectedChain === "ton"){
      await sendTON();
    } else {
      throw new Error("Unknown chain selection");
    }
  }catch(err){
    console.error(err);
    setStatus("Send failed: " + (err.message || err), "red");
  }
});

/* =========================
   EVM (Sepolia) functions
   ========================= */
async function connectEVM(){
  if(!web3Modal) initWeb3Modal();

  try{
    evmProvider = await web3Modal.connect();
  }catch(e){
    throw new Error("User closed wallet selection or connect failed");
  }
  // create ethers provider
  ethersProvider = new ethers.providers.Web3Provider(evmProvider);
  evmSigner = ethersProvider.getSigner();

  // check network: Sepolia chainId = 11155111 (0xAA36A7)
  const network = await ethersProvider.getNetwork();
  if(network.chainId !== 11155111){
    // try to switch network via wallet
    try {
      await evmProvider.request({
        method: "wallet_switchEthereumChain",
        params: [{ chainId: "0xAA36A7" }] // 11155111 in hex
      });
      setStatus("Switched to Sepolia.", "lightgreen");
    } catch (switchError) {
      // On some wallets, network may not be present and wallet_addEthereumChain is required.
      console.warn("Switch error:", switchError);
      // Inform the user:
      setStatus("Please switch your wallet to Sepolia testnet and reconnect.", "orange");
      connectedAccount = null;
      setAccount("");
      fundBtn.disabled = true;
      return;
    }
  }

  // get address
  const address = await evmSigner.getAddress();
  connectedAccount = address;
  setAccount(`Connected (EVM): ${address}`);
  setStatus("Connected to Sepolia (EVM).", "lightgreen");
  fundBtn.disabled = false;

  // optional: handle disconnects
  evmProvider.on && evmProvider.on("accountsChanged", (accounts) => {
    if(!accounts || accounts.length === 0){
      // disconnected
      setAccount("");
      setStatus("Disconnected.", "red");
      fundBtn.disabled = true;
    } else {
      connectedAccount = accounts[0];
      setAccount(`Connected (EVM): ${connectedAccount}`);
    }
  });
}

/* Send minimal ETH on Sepolia (0.001 ETH recommended for test) */
async function sendEVM(){
  if(!evmSigner) throw new Error("No EVM signer available");
  setStatus("Sending 0.001 Sepolia ETH...", "yellow");

  // amount to send (in ETH)
  const amount = "0.001";

  const tx = await evmSigner.sendTransaction({
    to: CONFIG.recipientEVM,
    value: ethers.utils.parseEther(amount)
  });

  setStatus(`Transaction sent: ${tx.hash}`, "lightgreen");
  // clickable link
  const link = document.createElement("a");
  link.href = `https://sepolia.etherscan.io/tx/${tx.hash}`;
  link.target = "_blank";
  link.textContent = "View on Sepolia Etherscan";
  statusP.innerHTML = ""; // clear then append link
  statusP.appendChild(document.createTextNode(`Transaction: ${tx.hash} — `));
  statusP.appendChild(link);
}

/* =========================
   Solana (Devnet) functions
   ========================= */
async function connectSolana(){
  // Phantom and compatible wallets expose window.solana
  if(!window.solana || !window.solana.isPhantom){
    // Not found
    throw new Error("Phantom wallet not found. Install Phantom and open this site in Phantom's browser or your desktop browser with Phantom extension.");
  }

  try{
    const resp = await window.solana.connect();
    const pubkey = resp.publicKey.toString();
    connectedAccount = pubkey;
    setAccount(`Connected (Solana): ${pubkey}`);
    setStatus("Connected to Phantom (Solana Devnet).", "lightgreen");
    fundBtn.disabled = false;
  }catch(e){
    throw new Error("User rejected Phantom connection or it failed.");
  }
}

async function sendSolana(){
  if(!window.solana || !window.solana.isPhantom) throw new Error("Phantom not available");
  setStatus("Creating Solana transfer (Devnet)...", "yellow");

  const connection = new solanaWeb3.Connection(solanaWeb3.clusterApiUrl("devnet"), "confirmed");
  const fromPubkey = window.solana.publicKey;
  const toPubkey = new solanaWeb3.PublicKey(CONFIG.recipientSOL);

  // amount in SOL -> you can change this (0.001 SOL)
  const lamports = solanaWeb3.LAMPORTS_PER_SOL * 0.001;

  // Build transaction
  const transaction = new solanaWeb3.Transaction().add(
    solanaWeb3.SystemProgram.transfer({
      fromPubkey,
      toPubkey,
      lamports: Math.round(lamports)
    })
  );

  // Let Phantom sign & send
  try{
    transaction.feePayer = fromPubkey;
    transaction.recentBlockhash = (await connection.getRecentBlockhash()).blockhash;
    const signed = await window.solana.signTransaction(transaction);
    const raw = signed.serialize();
    const txid = await connection.sendRawTransaction(raw);
    await connection.confirmTransaction(txid, "confirmed");

    setStatus(`Solana Tx sent: ${txid}`, "lightgreen");
    const link = document.createElement("a");
    link.href = `https://explorer.solana.com/tx/${txid}?cluster=devnet`;
    link.target = "_blank";
    link.textContent = "View on Solana Explorer (devnet)";
    statusP.innerHTML = "";
    statusP.appendChild(document.createTextNode(`Transaction: ${txid} — `));
    statusP.appendChild(link);
  }catch(err){
    console.error(err);
    throw new Error("Solana send failed: " + (err.message || err));
  }
}

/* =========================
   TON functions (scaffold + best-effort)
   ========================= */
async function connectTON(){
  if(!TonConnect || !window.TonConnect) {
    // fallback: try window.tonconnect
    if(window.TonConnect) {
      tonConnector = new window.TonConnect({manifestUrl: window.location.origin + "/manifest.json"});
    } else {
      throw new Error("TonConnect library not available. Install Tonkeeper and open in wallet, or ensure the TonConnect script loaded correctly.");
    }
  } else {
    tonConnector = new window.TonConnect.TonConnect({
      manifestUrl: window.location.origin + "/tonconnect-manifest.json"
    });
  }

  // trigger connect UI
  try{
    const state = await tonConnector.connect();
    // state.account is RFC-encoded address (b64/url-safe). tonConnector returns account state in different forms; handle gracefully.
    const account = (state && state.account) ? state.account : (tonConnector.account ? tonConnector.account : null);
    connectedAccount = account || "Connected (TON)";
    setAccount(`Connected (TON): ${connectedAccount}`);
    setStatus("Connected to TON (testnet).", "lightgreen");
    fundBtn.disabled = false;
  }catch(err){
    console.error(err);
    throw new Error("TON connection failed or was cancelled.");
  }
}

async function sendTON(){
  if(!tonConnector) throw new Error("TON connector not initialized");
  setStatus("Sending TON test transfer (small amount)...", "yellow");

  // TonConnect expects amount in decimals as string and target address; this API may vary by version.
  try{
    const tx = {
      to: CONFIG.recipientTON,
      value: "0.0001", // amount in TON (string) - small test amount
      // optional: payload, state init, etc.
    };

    // sendTransaction returns an object or promise; API differs by versions, so we try-catch and show the response.
    const result = await tonConnector.sendTransaction(tx);
    setStatus("TON transaction requested; check your wallet to finish.", "lightgreen");
    // Cannot always produce explorer link; instruct user:
    statusP.innerHTML = "TON transaction requested — open your TON wallet (Tonkeeper) to confirm and view transaction in the wallet's explorer.";
  }catch(err){
    console.error(err);
    throw new Error("TON send failed: " + (err.message || err));
  }
}

/* =========================
   Auto-reconnect logic for EVM (optional) when page loads
   ========================= */
window.addEventListener("load", async ()=>{
  // init modal
  initWeb3Modal();

  // if Web3Modal cached provider then restore it and set UI to EVM by default
  try{
    if(web3Modal && web3Modal.cachedProvider){
      // attempt auto reconnect only if EVM selected; if user stored EVM provider but selected another chain, they can click connect manually
      if(chainSelect.value === "evm"){
        setStatus("Auto-reconnecting to previous EVM wallet...", "yellow");
        await connectEVM();
      }
    }
  }catch(err){
    console.warn("Auto reconnect failed:", err);
  }
});