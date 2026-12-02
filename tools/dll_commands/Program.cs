using System;
using System.Collections.Generic;
using System.IO;
using System.Reflection.Metadata;
using System.Reflection.Metadata.Ecma335;
using System.Reflection.PortableExecutable;
using System.Text;

class P
{
    static MetadataReader md;
    static PEReader pe;

    static string TypeName(EntityHandle h)
    {
        if (h.IsNil) return "";
        if (h.Kind == HandleKind.TypeDefinition) return md.GetString(md.GetTypeDefinition((TypeDefinitionHandle)h).Name);
        if (h.Kind == HandleKind.TypeReference) return md.GetString(md.GetTypeReference((TypeReferenceHandle)h).Name);
        return "?";
    }

    static string Esc(string s)
    {
        var sb = new StringBuilder();
        foreach (char c in s)
        {
            if (c == '"') sb.Append("\\\"");
            else if (c == '\\') sb.Append("\\\\");
            else if (c == '\n') sb.Append("\\n");
            else if (c == '\r') sb.Append("\\r");
            else if (c == '\t') sb.Append("\\t");
            else if (c < 32) sb.Append("\\u" + ((int)c).ToString("x4"));
            else sb.Append(c);
        }
        return sb.ToString();
    }

    // sequência de operações relevantes do IL: strings (S:), inteiros (I:), chamadas (C:)
    static List<string> Ops(MethodDefinitionHandle mh)
    {
        var res = new List<string>();
        var m = md.GetMethodDefinition(mh);
        if (m.RelativeVirtualAddress == 0) return res;
        var body = pe.GetMethodBody(m.RelativeVirtualAddress);
        var r = body.GetILReader();
        while (r.RemainingBytes > 0)
        {
            int op = r.ReadByte();
            if (op == 0xFE) { op = 0xFE00 | r.ReadByte(); }
            switch (op)
            {
                case 0x72: { int tok = r.ReadInt32(); res.Add("S:" + md.GetUserString(MetadataTokens.UserStringHandle(tok & 0xFFFFFF))); break; }
                case 0x16: case 0x17: case 0x18: case 0x19: case 0x1A: case 0x1B: case 0x1C: case 0x1D: case 0x1E: res.Add("I:" + (op - 0x16)); break;
                case 0x15: res.Add("I:-1"); break;
                case 0x1F: res.Add("I:" + (sbyte)r.ReadByte()); break;
                case 0x20: res.Add("I:" + r.ReadInt32()); break;
                case 0x28: case 0x6F: case 0x73: case 0x29:
                    {
                        int tok = r.ReadInt32();
                        var h = MetadataTokens.EntityHandle(tok);
                        string name = "?";
                        try
                        {
                            if (h.Kind == HandleKind.MemberReference) { var mr = md.GetMemberReference((MemberReferenceHandle)h); name = TypeName(mr.Parent) + "::" + md.GetString(mr.Name); }
                            else if (h.Kind == HandleKind.MethodDefinition) { var d = md.GetMethodDefinition((MethodDefinitionHandle)h); name = TypeName(d.GetDeclaringType()) + "::" + md.GetString(d.Name); }
                        }
                        catch { }
                        res.Add("C:" + name);
                        break;
                    }
                default:
                    Skip(ref r, op);
                    break;
            }
        }
        return res;
    }

    static void Skip(ref BlobReader r, int op)
    {
        int n = 0;
        if (op >= 0xFE00)
        {
            int b = op & 0xFF;
            if (b == 0x06 || b == 0x07 || b == 0x15 || b == 0x16 || b == 0x1C) n = 4;
            else if (b >= 0x09 && b <= 0x0E) n = 2;
            else if (b == 0x12 || b == 0x19) n = 1;
        }
        else if (op >= 0x0E && op <= 0x13) n = 1;
        else if (op == 0x21 || op == 0x23) n = 8;
        else if (op == 0x22) n = 4;
        else if (op == 0x27) n = 4;
        else if (op >= 0x2B && op <= 0x37) n = 1;
        else if (op >= 0x38 && op <= 0x44) n = 4;
        else if (op == 0x45) { int c = r.ReadInt32(); n = 4 * c; }
        else if (op >= 0x70 && op <= 0x75) n = 4;
        else if (op == 0x79) n = 4;
        else if (op >= 0x7B && op <= 0x81) n = 4;
        else if (op == 0x8C || op == 0x8D || op == 0x8F || op == 0xA3 || op == 0xA4 || op == 0xA5 || op == 0xC2 || op == 0xC6 || op == 0xD0 || op == 0xDD) n = 4;
        else if (op == 0xDE) n = 1;
        for (int i = 0; i < n; i++) r.ReadByte();
    }

    static void Main(string[] args)
    {
        var fs = File.OpenRead(args[0]);
        pe = new PEReader(fs);
        md = pe.GetMetadataReader();
        var outp = new StringBuilder();
        outp.Append("[\n");
        bool first = true;
        // classes cuja cadeia de base chega em ConsoleCmdAbstract
        var baseOf = new Dictionary<TypeDefinitionHandle, string>();
        foreach (var th in md.TypeDefinitions)
        {
            var td = md.GetTypeDefinition(th);
            string bn = TypeName(td.BaseType);
            string n = md.GetString(td.Name);
            bool isCmd = bn.StartsWith("ConsoleCmd") || n == "ConsoleCmdAbstract";
            if (!isCmd) continue;
            
            if (!first) outp.Append(",\n");
            first = false;
            outp.Append("{\"type\":\"" + Esc(n) + "\",\"ns\":\"" + Esc(md.GetString(td.Namespace)) + "\",\"base\":\"" + Esc(bn) + "\",\"abstract\":" + (((td.Attributes & System.Reflection.TypeAttributes.Abstract) != 0) ? "true" : "false") + ",\"methods\":{");
            bool fm = true;
            foreach (var mh in td.GetMethods())
            {
                var m = md.GetMethodDefinition(mh);
                string mn = md.GetString(m.Name);
                List<string> ops;
                try { ops = Ops(mh); } catch (Exception e) { ops = new List<string> { "ERR:" + e.Message }; }
                if (!fm) outp.Append(",");
                fm = false;
                outp.Append("\"" + Esc(mn) + "\":[");
                for (int i = 0; i < ops.Count; i++) { if (i > 0) outp.Append(","); outp.Append("\"" + Esc(ops[i]) + "\""); }
                outp.Append("]");
            }
            outp.Append("}}");
        }
        outp.Append("\n]\n");
        File.WriteAllText(args[1], outp.ToString(), new UTF8Encoding(false));
        Console.WriteLine("ok");
    }
}
