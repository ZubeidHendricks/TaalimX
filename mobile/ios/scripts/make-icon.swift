import CoreGraphics
import ImageIO
import Foundation
// TaalimX app icon: the website's khatam (eight-point star) mark in cream with a gold centre,
// on an emerald field with a soft top-left glow. Colours = website tokens.
func hsl(_ h: Double, _ s: Double, _ l: Double) -> CGColor {
  let c = (1 - abs(2*l - 1)) * s, x = c * (1 - abs((h/60).truncatingRemainder(dividingBy: 2) - 1)), m = l - c/2
  let (r, g, b): (Double, Double, Double) = h < 60 ? (c,x,0) : h < 120 ? (x,c,0) : h < 180 ? (0,c,x) : h < 240 ? (0,x,c) : h < 300 ? (x,0,c) : (c,0,x)
  return CGColor(srgbRed: r+m, green: g+m, blue: b+m, alpha: 1)
}
let size = 1024, S = CGFloat(size)
let cs = CGColorSpace(name: CGColorSpace.sRGB)!
let ctx = CGContext(data: nil, width: size, height: size, bitsPerComponent: 8, bytesPerRow: 0, space: cs,
                    bitmapInfo: CGImageAlphaInfo.noneSkipLast.rawValue)!
// Background: emerald with a lighter glow toward the top-left
ctx.setFillColor(hsl(163, 0.64, 0.17)); ctx.fill(CGRect(x: 0, y: 0, width: S, height: S))
let glow = CGGradient(colorsSpace: cs, colors: [hsl(160, 0.55, 0.30), hsl(163, 0.64, 0.17)] as CFArray, locations: [0, 1])!
ctx.drawRadialGradient(glow, startCenter: CGPoint(x: S*0.3, y: S*0.78), startRadius: 0,
                       endCenter: CGPoint(x: S*0.3, y: S*0.78), endRadius: S*0.95, options: [.drawsAfterEndLocation])
// Star: two rounded squares, one rotated 45° (the website's khatam mark)
func star(_ side: CGFloat, _ color: CGColor, shadow: Bool) {
  let rect = CGRect(x: -side/2, y: -side/2, width: side, height: side)
  let path = CGPath(roundedRect: rect, cornerWidth: side*0.09, cornerHeight: side*0.09, transform: nil)
  ctx.saveGState(); ctx.translateBy(x: S/2, y: S/2)
  if shadow { ctx.setShadow(offset: CGSize(width: 0, height: -S*0.012), blur: S*0.04, color: CGColor(srgbRed: 0, green: 0.1, blue: 0.06, alpha: 0.35)) }
  ctx.beginTransparencyLayer(auxiliaryInfo: nil)
  ctx.setFillColor(color)
  ctx.addPath(path); ctx.fillPath()
  ctx.rotate(by: .pi/4); ctx.addPath(path); ctx.fillPath()
  ctx.endTransparencyLayer(); ctx.restoreGState()
}
let outer = S * 0.42
star(outer, hsl(40, 0.33, 0.97), shadow: true)          // cream star
star(outer * 0.70, hsl(163, 0.64, 0.17), shadow: false)  // inset emerald star
let r = outer * 0.15                                     // gold centre
ctx.setFillColor(hsl(38, 0.72, 0.52)); ctx.fillEllipse(in: CGRect(x: S/2-r, y: S/2-r, width: 2*r, height: 2*r))
let dest = CGImageDestinationCreateWithURL(URL(fileURLWithPath: CommandLine.arguments[1]) as CFURL, "public.png" as CFString, 1, nil)!
CGImageDestinationAddImage(dest, ctx.makeImage()!, nil); CGImageDestinationFinalize(dest)
