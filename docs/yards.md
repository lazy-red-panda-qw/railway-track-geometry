# Yard collection · 站场图集

[English](../README.md) · [中文](../README.zh-CN.md) · [API](api.md)

These three fictional layouts are stored as editable drawings. Open a scene in **Yards** or import its JSON in **Editor**. A and B mark the travel direction for the selected itinerary. Select a callout for a close-up, double-click to fit or use the route cycle to compare alternatives.

三个虚构站场都用普通中心线图纸生成。可在“站场示例”里选择，也可以把各自的 JSON 导入“自由绘制”。A、B 标记进路方向，选择设备标注可放大，双击恢复全景。转入编辑器后会保留道岔位置，进路菜单、标注和站台只在图集显示。

## East Quay Yard · 东港编组场

[JSON](../examples/east-quay.json) · `#yards/east-quay` · 1435 mm · 14 devices · 4 routes

![East Quay Yard](east-quay.png)

Compare the 316.0 m through line with the 329.5 m outside loop. Selecting track 4 uses both end ladders. Follow the numbered tracks to see how one change at the entrance affects the exit.

对比直通线路的 316.0 米和外侧绕行的 329.5 米。选择“西口 · 4 道”，观察线路怎样通过两端连续排列的道岔进入 4 道，再回到正线。

## Northbank Terminal · 北岸终到站

[JSON](../examples/northbank.json) · `#yards/northbank` · 1435 mm · 11 devices · 6 routes

![Northbank Terminal](northbank.png)

Compare the north and south approaches to the six terminal tracks. The scissors crossover contains a fixed diamond. Only its straight diagonals are valid. The turnouts on either side perform the actual line changes.

从双线入口依次进入六条尽头线。交叉渡线中心是固定菱形，只允许沿原方向穿越。转线由两端的道岔完成。

## Pine Ridge Junction · 松岭联络站

[JSON](../examples/pine-ridge.json) · `#yards/pine-ridge` · 1067 mm · 8 devices · 5 routes

![Outside double slip at Pine Ridge](pine-ridge.png)

Compare **Mountain line** with **Slip to east**. The western outside double slip allows a change of line. The eastern switch diamond only supports crossing movements. The 18.43° angle leaves too little heel clearance for the inside slip in this model.

对比“山线直通”和“经交分至东口”。西侧外置复式交分允许转线，东侧可动心轨只允许直通。想复现窄轨间距问题，可以转入编辑器，把西侧设备改成内置复式交分，查看跟端过近的警告。

## How the routes work · 进路计算

Each entry in [itineraries.ts](../demo/itineraries.ts) lists centerlines in travel order. The example viewer follows the split graph west to east, checks every port pair and measures the drawn path including local slip guides. Displayed lengths are rounded to 0.1 m. The paths illustrate permitted connectivity on these examples. The JSON stores the geometry separately from the viewer's presentation.

示例用中心线 ID 指定途经顺序。程序按由西向东的方向遍历分段后的线路，逐个核对道岔端口连接，将交分导向曲线纳入长度，最后显示到 0.1 米。图纸本身只描述几何和设备设置。
