# 盲讀預測（讀 #16、PR、evidence 前）
e8209e1 docs/js/main 走 World::new → strandReader → 多層 Canvas 路徑；b737339 是 World::incense + CPU WASM mask + Canvas，舊路徑只給 todo。兩者不能直接作等質比值。desktop World::new + ribbon mesh/dots 另立。
固定 q=1、active、dt=1/60。N 縷、P 節點、S 原始插值印章、K 留存、F 裁後方形訪問、A 畫幅、D 顯示像素。預測平漂 step O(N+todo節點)，pull/drift O(P)，collect O(P)，展開 O(P+S)，光柵 O(K+Σ寬+F)，清空、pack、copy、put O(A)，合成依 D 與 dirty region。常駐 O(P+K+A+D)。F 約隨直徑平方，重疊不減迴圈，只改局部性。預期 dense F 主導，低密度 A 下限重要。固定 stamp/空 render/等面積重疊掃描，替換混合核驗證。分離同步服務時間與非同步呈現。先驗 10× 必須把所有未動成本壓在 10% 內。
