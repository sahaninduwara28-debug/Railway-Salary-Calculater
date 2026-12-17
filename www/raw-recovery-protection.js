(function(root){
  'use strict';
  const RAW_RECOVERY_KEY='salaryProRecoveryRaw';
  const ORIGINAL_STATE_KEY='salaryProUltimate';

  function create(storage){
    if(!storage||typeof storage.getItem!=='function'||typeof storage.removeItem!=='function'){
      throw new TypeError('A compatible local storage object is required.');
    }
    const verifiedRecords=new WeakSet();
    async function sha256(text){
      const cryptoObject=root.crypto;
      if(!cryptoObject?.subtle?.digest)throw new Error('Secure SHA-256 verification is unavailable in this WebView.');
      const bytes=new TextEncoder().encode(text);
      const digest=await cryptoObject.subtle.digest('SHA-256',bytes);
      return {sha256:Array.from(new Uint8Array(digest),value=>value.toString(16).padStart(2,'0')).join(''),bytes:bytes.length};
    }
    async function verifyExport(fileText){
      if(typeof fileText!=='string')throw new TypeError('The selected recovery file must be readable as text.');
      const current=storage.getItem(RAW_RECOVERY_KEY);
      if(typeof current!=='string'||current.length===0)throw new Error('No local raw recovery copy is available.');
      if(fileText!==current)throw new Error('The selected file does not exactly match the current local recovery copy. Nothing was cleared.');
      const [localFingerprint,fileFingerprint]=await Promise.all([sha256(current),sha256(fileText)]);
      if(localFingerprint.sha256!==fileFingerprint.sha256||localFingerprint.bytes!==fileFingerprint.bytes){
        throw new Error('The selected file checksum or byte length does not match. Nothing was cleared.');
      }
      const record=Object.freeze({verified:true,sha256:localFingerprint.sha256,bytes:localFingerprint.bytes});
      verifiedRecords.add(record);
      return record;
    }
    async function clearVerified(record){
      if(!record||!verifiedRecords.has(record))throw new Error('A recovery file verified in this session is required before clearing.');
      const current=storage.getItem(RAW_RECOVERY_KEY);
      if(typeof current!=='string'||current.length===0)throw new Error('The local recovery copy is no longer present.');
      const fingerprint=await sha256(current);
      if(fingerprint.sha256!==record.sha256||fingerprint.bytes!==record.bytes){
        throw new Error('The local recovery copy changed after verification. Export and verify the latest copy again.');
      }
      const original=storage.getItem(ORIGINAL_STATE_KEY);
      let originalCorruptSourceCleared=false,validCurrentStatePreserved=false;
      if(original===current){
        originalCorruptSourceCleared=true;
      }else if(original!==null){
        let parsed;
        try{parsed=JSON.parse(original);}catch(_){
          throw new Error('The original saved data changed and is still unreadable. The app retained both copies; export and verify the latest recovery data first.');
        }
        if(!parsed||typeof parsed!=='object'||Array.isArray(parsed)){
          throw new Error('The current saved data does not look like a valid app state. The recovery copy was retained.');
        }
        validCurrentStatePreserved=true;
      }
      if(originalCorruptSourceCleared)storage.removeItem(ORIGINAL_STATE_KEY);
      storage.removeItem(RAW_RECOVERY_KEY);
      if(storage.getItem(RAW_RECOVERY_KEY)!==null)throw new Error('The local recovery copy could not be confirmed as removed.');
      if(originalCorruptSourceCleared&&storage.getItem(ORIGINAL_STATE_KEY)!==null){
        throw new Error('The damaged original source could not be confirmed as removed.');
      }
      verifiedRecords.delete(record);
      return Object.freeze({recoveryCopyCleared:true,originalCorruptSourceCleared,validCurrentStatePreserved});
    }
    return Object.freeze({verifyExport,clearVerified});
  }
  root.SalaryProRawRecovery=Object.freeze({create});
})(window);
