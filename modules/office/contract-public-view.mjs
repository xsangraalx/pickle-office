/**
 * Pickle AI Village
 * SC-02-A | Contract public view adapter
 *
 * 공통 계약 publicSnapshot() 규격으로 공개 뷰를 만든다.
 * 브리지의 실제 데이터(업무·승인·알림·목표·위치·수익)는 참조하지 않는다.
 */

import { publicSnapshot, CONTRACT_VERSION } from "../../contracts/shared-contract.mjs";

export function createContractPublicView() {
  return Object.freeze({
    getSnapshot() {
      const snapshot = publicSnapshot();

      return Object.freeze({
        contractVersion: snapshot.contractVersion ?? CONTRACT_VERSION,
        mode: snapshot.mode,
        characters: snapshot.characters.map(character => ({
          staffId: character.staffId,
          effectiveStatus: "unknown",
          animationHint: "neutral"
        })),
        dataIntegration: {
          status: "not_connected"
        }
      });
    }
  });
}
