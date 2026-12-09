import { describe, expect, it } from "vitest";

import { serializeJsonLd } from "@/lib/seo";

describe("serializeJsonLd", () => {
  it("cannot end the script tag, and reads back as the same data", () => {
    const data = { "@type": "Hospital", name: "Evil </script><script>alert(1)</script> & Sons <b>" };
    const output = serializeJsonLd(data);
    expect(output).not.toMatch(/[<>&]/);
    expect(JSON.parse(output)).toEqual(data);
  });
});
