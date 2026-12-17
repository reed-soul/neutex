import {
  Extension,
  ExtensionProperty,
  type IProperty,
  type Nullable,
  NodeIO,
  PropertyType,
  type ReaderContext,
  type WriterContext,
} from "@gltf-transform/core";
import {
  NEUTEX_TEXTURE_NEURAL_EXTENSION,
  type NeutexTextureNeuralBundle,
  type NeutexTextureNeuralChannels,
} from "@neutex/format";
import { readBufferViewBytes } from "./buffer-view";
import { fail } from "./errors";

const NAME = NEUTEX_TEXTURE_NEURAL_EXTENSION;
const MIME_OCTET_STREAM = "application/octet-stream";

interface IBundle extends IProperty {
  uri: string | null;
  mimeType: string | null;
  outputChannelCount: number | null;
}

const BUNDLE_PAYLOADS = new WeakMap<NeutexNeuralBundle, Uint8Array>();

interface IMaterialBinding extends IProperty {
  bundle: number;
}

const MATERIAL_CHANNELS = new WeakMap<NeutexNeuralMaterial, NeutexTextureNeuralChannels>();

function cloneChannels(channels: NeutexTextureNeuralChannels): NeutexTextureNeuralChannels {
  const next: NeutexTextureNeuralChannels = {
    ...(channels.baseColor ? { baseColor: [...channels.baseColor] } : {}),
    ...(channels.metallicRoughness ? { metallicRoughness: [...channels.metallicRoughness] } : {}),
    ...(channels.occlusion ? { occlusion: [...channels.occlusion] } : {}),
    ...(channels.emissive ? { emissive: [...channels.emissive] } : {}),
    ...(channels.normalXY ? { normalXY: [...channels.normalXY] } : {}),
    ...(channels.normalXYZ ? { normalXYZ: [...channels.normalXYZ] } : {}),
  };
  return next;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export class NeutexNeuralBundle extends ExtensionProperty<IBundle> {
  public static override EXTENSION_NAME: typeof NAME = NAME;
  public declare extensionName: typeof NAME;
  public declare propertyType: "NeutexNeuralBundle";
  public declare parentTypes: [PropertyType.ROOT];

  protected override init(): void {
    this.extensionName = NAME;
    this.propertyType = "NeutexNeuralBundle";
    this.parentTypes = [PropertyType.ROOT];
  }

  protected override getDefaults(): Nullable<IBundle> {
    return Object.assign(super.getDefaults() as IProperty, {
      uri: null,
      mimeType: null,
      outputChannelCount: null,
    });
  }

  public getURI(): string | null {
    return this.get("uri");
  }

  public setURI(uri: string | null): this {
    return this.set("uri", uri);
  }

  public getMimeType(): string | null {
    return this.get("mimeType");
  }

  public setMimeType(mimeType: string | null): this {
    return this.set("mimeType", mimeType);
  }

  public getOutputChannelCount(): number | null {
    return this.get("outputChannelCount");
  }

  public setOutputChannelCount(count: number | null): this {
    return this.set("outputChannelCount", count);
  }

  public getData(): Uint8Array | null {
    return BUNDLE_PAYLOADS.get(this) ?? null;
  }

  public setData(data: Uint8Array | null): this {
    if (data === null) {
      BUNDLE_PAYLOADS.delete(this);
    } else {
      BUNDLE_PAYLOADS.set(this, data);
    }
    return this;
  }
}

export class NeutexNeuralMaterial extends ExtensionProperty<IMaterialBinding> {
  public static override EXTENSION_NAME: typeof NAME = NAME;
  public declare extensionName: typeof NAME;
  public declare propertyType: "NeutexNeuralMaterial";
  public declare parentTypes: [PropertyType.MATERIAL];

  protected override init(): void {
    this.extensionName = NAME;
    this.propertyType = "NeutexNeuralMaterial";
    this.parentTypes = [PropertyType.MATERIAL];
  }

  protected override getDefaults(): Nullable<IMaterialBinding> {
    return Object.assign(super.getDefaults() as IProperty, {
      bundle: 0,
    });
  }

  public getBundleIndex(): number {
    return this.get("bundle");
  }

  public setBundleIndex(index: number): this {
    return this.set("bundle", index);
  }

  public getChannels(): NeutexTextureNeuralChannels {
    return cloneChannels(MATERIAL_CHANNELS.get(this) ?? {});
  }

  public setChannels(channels: NeutexTextureNeuralChannels): this {
    MATERIAL_CHANNELS.set(this, cloneChannels(channels));
    return this;
  }
}

export class NeutexTextureNeuralExtension extends Extension {
  public static override readonly EXTENSION_NAME: typeof NAME = NAME;
  public override readonly extensionName: typeof NAME = NAME;
  public override readonly prewriteTypes: PropertyType[] = [PropertyType.BUFFER];

  public createBundle(name = ""): NeutexNeuralBundle {
    return new NeutexNeuralBundle(this.document.getGraph(), name);
  }

  public createMaterial(name = ""): NeutexNeuralMaterial {
    return new NeutexNeuralMaterial(this.document.getGraph(), name);
  }

  public listBundles(): NeutexNeuralBundle[] {
    return this.listProperties().filter(
      (property): property is NeutexNeuralBundle => property instanceof NeutexNeuralBundle,
    );
  }

  public override prewrite(context: WriterContext, _propertyType: PropertyType): this {
    const payloads: Uint8Array[] = [];
    for (const bundle of this.listBundles()) {
      if (bundle.getURI()) {
        continue;
      }
      const data = bundle.getData();
      if (!data) {
        fail(`embedded bundle ${bundle.getName() || "(unnamed)"} is missing payload bytes`);
      }
      payloads.push(data);
    }
    if (payloads.length === 0) {
      return this;
    }
    const root = this.document.getRoot();
    const buffer = root.listBuffers()[0] ?? this.document.createBuffer();
    const existing = context.otherBufferViews.get(buffer) ?? [];
    context.otherBufferViews.set(buffer, [...existing, ...payloads]);
    return this;
  }

  public override read(context: ReaderContext): this {
    const jsonDoc = context.jsonDoc;
    const rootExt = jsonDoc.json.extensions?.[NAME];
    if (!isRecord(rootExt) || !Array.isArray(rootExt.bundles)) {
      return this;
    }

    const bundles = rootExt.bundles.map((entry, index) => this.readBundle(jsonDoc, entry, index));

    const materialDefs = jsonDoc.json.materials ?? [];
    materialDefs.forEach((materialDef, materialIndex) => {
      const raw = materialDef.extensions?.[NAME];
      if (!isRecord(raw)) {
        return;
      }
      const material = context.materials[materialIndex];
      if (!material) {
        return;
      }
      if (typeof raw.bundle !== "number" || !Number.isInteger(raw.bundle)) {
        fail(`materials[${materialIndex}] ${NAME}.bundle must be an integer`);
      }
      if (!isRecord(raw.channels)) {
        fail(`materials[${materialIndex}] ${NAME}.channels must be an object`);
      }
      const binding = this.createMaterial();
      binding.setBundleIndex(raw.bundle);
      binding.setChannels(raw.channels as NeutexTextureNeuralChannels);
      material.setExtension(NAME, binding);
    });

    void bundles;
    return this;
  }

  public override write(context: WriterContext): this {
    const jsonDoc = context.jsonDoc;
    const bundles = this.listBundles();
    if (bundles.length === 0) {
      return this;
    }

    const bundleDefs: NeutexTextureNeuralBundle[] = bundles.map((bundle) => {
      const uri = bundle.getURI();
      const name = bundle.getName();
      const outputChannelCount = bundle.getOutputChannelCount();
      const extras = bundle.getExtras();
      if (uri) {
        const def: NeutexTextureNeuralBundle = {
          uri,
          ...(name ? { name } : {}),
          ...(outputChannelCount !== null ? { outputChannelCount } : {}),
          ...(Object.keys(extras).length > 0 ? { extras } : {}),
        };
        return def;
      }
      const data = bundle.getData();
      if (!data) {
        fail(`embedded bundle ${name || "(unnamed)"} is missing payload bytes`);
      }
      const bufferView = context.otherBufferViewsIndexMap.get(data);
      if (bufferView === undefined) {
        fail(`embedded bundle ${name || "(unnamed)"} was not assigned a bufferView`);
      }
      const def: NeutexTextureNeuralBundle = {
        bufferView,
        mimeType: MIME_OCTET_STREAM,
        ...(name ? { name } : {}),
        ...(outputChannelCount !== null ? { outputChannelCount } : {}),
        ...(Object.keys(extras).length > 0 ? { extras } : {}),
      };
      return def;
    });

    jsonDoc.json.extensions = jsonDoc.json.extensions ?? {};
    jsonDoc.json.extensions[NAME] = { bundles: bundleDefs };

    this.document
      .getRoot()
      .listMaterials()
      .forEach((material) => {
        const binding = material.getExtension<NeutexNeuralMaterial>(NAME);
        if (!binding) {
          return;
        }
        const materialIndex = context.materialIndexMap.get(material);
        if (materialIndex === undefined) {
          return;
        }
        const materialDef = jsonDoc.json.materials?.[materialIndex];
        if (!materialDef) {
          return;
        }
        materialDef.extensions = materialDef.extensions ?? {};
        materialDef.extensions[NAME] = {
          bundle: binding.getBundleIndex(),
          channels: binding.getChannels(),
        };
      });

    return this;
  }

  private readBundle(jsonDoc: ReaderContext["jsonDoc"], entry: unknown, index: number): NeutexNeuralBundle {
    if (!isRecord(entry)) {
      fail(`bundles[${index}] must be an object`);
    }
    const bundle = this.createBundle(typeof entry.name === "string" ? entry.name : "");
    if (typeof entry.outputChannelCount === "number") {
      bundle.setOutputChannelCount(entry.outputChannelCount);
    }
    if (typeof entry.uri === "string") {
      bundle.setURI(entry.uri);
      const fromResources = jsonDoc.resources[entry.uri];
      if (fromResources) {
        bundle.setData(fromResources);
      }
      return bundle;
    }
    if (typeof entry.bufferView !== "number") {
      fail(`bundles[${index}] must have either uri or bufferView`);
    }
    bundle.setMimeType(typeof entry.mimeType === "string" ? entry.mimeType : MIME_OCTET_STREAM);
    bundle.setData(readBufferViewBytes(jsonDoc, entry.bufferView));
    return bundle;
  }
}

export function createNeutexIO(): NodeIO {
  return new NodeIO().registerExtensions([NeutexTextureNeuralExtension]);
}

export function getOrCreateExtension(
  document: import("@gltf-transform/core").Document,
): NeutexTextureNeuralExtension {
  const existing = document
    .getRoot()
    .listExtensionsUsed()
    .find((extension): extension is NeutexTextureNeuralExtension => {
      return extension.extensionName === NAME;
    });
  return existing ?? document.createExtension(NeutexTextureNeuralExtension);
}
