import AppKit

let size = NSSize(width: 1024, height: 1024)
let image = NSImage(size: size, flipped: false) { _ in
    let tile = NSBezierPath(roundedRect: NSRect(x: 96, y: 84, width: 832, height: 852), xRadius: 175, yRadius: 175)
    let brown = NSColor(srgbRed: 0.32, green: 0.20, blue: 0.15, alpha: 1)
    brown.setFill()
    tile.fill()
    NSGradient(starting: brown.highlight(withLevel: 0.12)!, ending: brown.shadow(withLevel: 0.27)!)?.draw(in: tile, angle: -40)
    let seam = NSBezierPath(roundedRect: NSRect(x: 125, y: 113, width: 774, height: 794), xRadius: 148, yRadius: 148)
    seam.lineWidth = 4
    NSColor(srgbRed: 0.74, green: 0.55, blue: 0.42, alpha: 0.55).setStroke()
    seam.stroke()
    let points: [NSPoint] = [
        .init(x: 284, y: 741), .init(x: 742, y: 741), .init(x: 742, y: 656),
        .init(x: 465, y: 386), .init(x: 733, y: 386), .init(x: 733, y: 283),
        .init(x: 275, y: 283), .init(x: 275, y: 372), .init(x: 550, y: 638), .init(x: 284, y: 638)
    ]
    let mark = NSBezierPath()
    mark.move(to: points[0])
    for point in points.dropFirst() { mark.line(to: point) }
    mark.close()
    NSColor(srgbRed: 0.96, green: 0.85, blue: 0.68, alpha: 1).setFill()
    mark.fill()
    return true
}
let rep = NSBitmapImageRep(data: image.tiffRepresentation!)!
try rep.representation(using: .png, properties: [:])!.write(to: URL(fileURLWithPath: CommandLine.arguments[1]))
