# Geometry notes · 几何说明

## Fixed crossings · 固定平交

![High-angle crossing](crossing.png)

At 55° the drawing model switches from an elongated diamond to four compact cast corners. The crossing is cut in both directions. Sleepers follow the approaches instead of an averaged orientation that becomes unstable near 90°. This threshold and the corner dimensions are visualization parameters.

结构参考 Satya P. Singh、David D. Davis、Don Guillen、David Williams（2004）[Reducing the Adverse Effects of Wheel Impacts on Special Trackwork Foundations，图 1](https://railroads.dot.gov/sites/fra.dot.gov/files/fra_net/1306/DOT-FRA-ORD-04-08%20Reducing%20the%20Adverse%20Effects%20of%20Wheel%20Impacts%20on%20Special%20Trackwork%20Foundations.pdf#page=11)，以及 voestalpine Railway Systems Nortrak 的 [Diamond Crossings – Manganese Insert Design](https://www.voestalpine.com/nortrak/en/products/Diamond-Crossings-Manganese-Insert-Design/)。可对照[加拿大 Davenport 平交实景](https://www.railpath.ca/visit)观察两条线路的交叉区域。

## Switch diamonds · 可动心轨

![Switch diamond at half throw](heart.png)

The model rotates four tapered tongues around fixed heels, pairing opposite movements. It omits the real mechanism's elasticity and linkages. Drag the throw slider in the switch diamond preset to inspect intermediate positions.

参考英国铁路事故调查局 RAIB，2026，[Denbigh Hall South Junction 调查报告 04/2026，第 18–19 段、图 7–8](https://assets.publishing.service.gov.uk/media/69df4f1eb0b0b93055e04fd3/R042026_260413_Denbigh_Hall_South_Junction.pdf#page=15)。采用相向的活动轨与两组反向设置的动作关系。跟端转轴、尖端距离和行程使用可视化几何近似，未模拟具体转辙机的连杆和钢轨弹性。

## Clearance diagnostics · 净空提示

The editor warns when an inside slip's blade heel falls within 0.25 m of the center of an obtuse crossing. This is a geometric proximity warning. The separate pixel test checks the rendered flangeways and rail heads.

同一组内置交分的尖轨跟端到钝角辙叉中心不足 0.25 米时，编辑器提示检查。这个阈值是图形诊断参数。像素测试另行检查轮缘槽与轨头。预设轨距、轨头、动程等尺寸集中在 [trackStandards.ts](../src/trackStandards.ts)，用于游戏和可视化。

## Guard fit and joints · 护轨与接头

![The second joint in a staggered three-way](joint-en.png)

Inside slips share a running rail before the blade tip. Railform projects the guard onto the local normal of the turning curve and moves it inward where the nominal straight placement would obstruct the flange. The tip offset projected along the approach reserves room for the opposing guards. Final clipping still checks the surrounding rails and moving blades.

At the second toe of a staggered three-way, the approach runs back along the shared main. For straight tangents meeting at angle θ, each inside offset rail is trimmed by h × tan(θ/2), where h is half the sum of gauge and head width. The two cut ends meet at the same point.

Blade width is computed from the change in outer face relative to a full-width section. A fully planed section with zero correction keeps the exact nominal head width.

![错位三开第二接头的放大图](joint-zh.png)

交分道岔的尖轨起点之前，直行和转向共用走行轨。护轨沿转向曲线的局部法向检查距离，在可能挤占轮缘槽的位置向内调整。尖端偏距沿来向的投影为两侧护轨留出纵向空间。最终仍按周围钢轨和尖轨的位置裁剪。

错位三开的第二处分岔沿共用正线向后找来向。两条直线夹角为 θ 时，两根内侧偏移轨各修剪 h × tan(θ/2)，其中 h 为轨距与轨头宽度之和的一半。两个端点在斜接位置相遇。

尖轨厚度由实际外缘相对满宽外缘的法向偏差计算。达到满宽且不需要纠偏时，保留轨头公称宽度，避免大坐标相减造成微小回退。
