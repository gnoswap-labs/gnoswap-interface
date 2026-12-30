import { QRCodeSVG } from "qrcode.react";
import { QRCodeContainer } from "./QRCode.styled";

type Props = {
  text: string;
  size: number;
  /** Drawn over the center; none when left out. */
  logo?: string;
};

export const QRCodeGenerator = ({ text, size = 200, logo }: Props) => {
  return (
    <QRCodeContainer>
      <QRCodeSVG
        value={text}
        size={size}
        imageSettings={
          logo ? { src: logo, x: undefined, y: undefined, height: 24, width: 24, excavate: false } : undefined
        }
      />
    </QRCodeContainer>
  );
};
