# S0-14 외부 에셋 기록 — KayKit Furniture Bits

지시서 11-D(외부 에셋 기록)에 따른 기록입니다. 라이선스 원문은 저장소에 함께 커밋했습니다.

## 팩 정보

| 항목 | 값 |
|---|---|
| 에셋명 | KayKit : Furniture Bits (1.0) |
| 제작·배포 | Kay Lousberg (www.kaylousberg.com) |
| 라이선스 | **CC0 1.0 (Creative Commons Zero)** — 개인·교육·상업 프로젝트 무료 사용, 저작자 표시 불필요(권장) |
| 라이선스 원문 | 저장소 `assets/3d/kaykit-furniture/LICENSE.txt` (원문 그대로 보존) |
| 원본 URL | https://github.com/KayKit-Game-Assets/KayKit-Furniture-Bits-1.0 (`addons/kaykit_furniture_bits/Assets/gltf/`) |
| 제작일(팩 기준) | 2023-09-08 |
| 다운로드 시점 | 2026-12-01 08:05 KST |
| 형식 | glTF 2.0 (.gltf + .bin) + 공용 텍스처 아틀라스 1장 |
| 전체 원본 팩 | 53종 가구, glTF+bin 합계 약 829 KB, 아틀라스 1,024² 1장 |

## 이번 S0에서 사용한 파일 (6점)

| 파일 | 용도(배치) | .gltf | .bin | 합계 |
|---|---|---|---|---|
| `chair_A_wood.gltf` | 본사 2층 CEO실 의자 | 3,032 | 16,504 | 19,536 |
| `lamp_table.gltf` | 본사 2층 CEO실 스탠드 | 3,029 | 12,816 | 15,845 |
| `cactus_medium_A.gltf` | 본사 1층 로비 화분 | 3,072 | 17,536 | 20,608 |
| `shelf_B_small_decorated.gltf` | 본사 1층 서가 | 3,071 | 23,416 | 26,487 |
| `rug_rectangle_A.gltf` | 카페 라운지 러그 | 2,971 | 1,800 | 4,771 |
| `table_medium.gltf` | 카페 라운지 테이블 | 2,973 | 9,328 | 12,301 |
| `furniturebits_texture.png` | 공용 아틀라스(위 6점 공유) | — | — | 15,605 |
| `LICENSE.txt` | 라이선스 원문 | — | — | 827 |

**원본 대비 적용 용량**: 115,980 bytes (약 113 KB, 약 0.11 MB) — 원본 팩 829 KB의 14%.
런타임 외부 다운로드 없음: 저장소에 직접 포함하고 같은 출처에서 로드합니다.

## 적용 방식(수정 사항)

1. **재질 통일**: 6점 모두 같은 아틀라스를 쓰므로, 로드 후 원본 glTF 재질을 하나의 공통 `MeshStandardMaterial`(roughness 0.62 / metalness 0 / envMapIntensity 0.5, color 흰색)로 대체했습니다. 팩 고유의 색은 아틀라스에 그대로 남아 있고, 반사·거칠기만 마을 기준으로 통일됩니다.
2. **크기 통일**: 모델별 바운딩박스로 높이를 목표값(의자 0.95 m, 스탠드 0.62 m, 화분 0.98 m, 서가 1.25 m, 테이블 0.45 m, 러그 폭 2.2 m)에 맞춰 스케일했습니다. 1 unit = 1 m 규칙을 유지합니다.
3. **병합**: 6점을 하나의 `BufferGeometry`로 병합해 **draw call 1회**로 그립니다(정적 병합 파이프라인 유지). 병합 결과는 `kaykit-furniture` 메시 1개입니다.
4. **제외**: 나머지 47종은 이번 단계에서 사용하지 않았고 저장소에도 넣지 않았습니다(필요한 에셋만 선별).
5. **DRACO 미사용**: 모델당 20 KB 미만이라 디코더(약 300 KB) 비용이 더 큽니다. 무압축 + gzip이 유리합니다.

## 확인 사항

- `couch.gltf`는 검토 중 받았으나 배치하지 않아 저장소에서 제외했습니다.
- 원본 LICENSE 원문을 수정 없이 보존했습니다(11-D "라이선스 원문 보존 여부: 보존").
- 출처 표기는 이 문서와 저장소 README로 남깁니다(CC0이므로 의무는 아님).
