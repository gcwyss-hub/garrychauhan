# Shrinks the reel's engine ("Simplified Car Engine" by Versal, CC BY 4.0) to a small file for the site.
# blender -b --factory-startup -P tools/pack-engine.py -- engine.blend out.bin
import bpy,sys,gzip,struct,math; from array import array
a=sys.argv[sys.argv.index('--')+1:]; bpy.ops.wm.open_mainfile(filepath=a[0])
KIND=lambda n:1 if n=='Material.001' else 2 if n in('Material.004','Root') else 3 if n in('Material.005','Material') else 0   # 0 alloy, 1 dark cover, 2 steel, 3 black
P=array('h'); N=array('b'); I=array('H'); lo=[9]*3; hi=[-9]*3; base=0; tot=0; S=.72
for o in [o for o in bpy.data.objects if o.type=='MESH']:
    n=len(o.data.polygons); want=26 if o.name.startswith('Bolt') else min(n,max(24,int(720*(max(o.dimensions)/.5)**1.2))) if n>200 else n
    for m in list(o.modifiers): o.modifiers.remove(m)
    if n>want: m=o.modifiers.new('d','DECIMATE'); m.ratio=want/n
    k=KIND(o.data.materials[0].name if o.data.materials and o.data.materials[0] else '')
    d=o.evaluated_get(bpy.context.evaluated_depsgraph_get()); me=d.to_mesh(); me.transform(o.matrix_world); me.calc_loop_triangles()
    try: me.set_sharp_from_angle(angle=math.radians(35))
    except Exception: pass
    seen={}; cn=me.corner_normals
    for t in me.loop_triangles:
        for l in t.loops:
            v=me.vertices[me.loops[l].vertex_index].co; q=cn[l].vector; p=(v.y,v.z,v.x); r=(q.y,q.z,q.x); key=tuple(round(c*4000) for c in p)+tuple(round(c*20) for c in r)
            if key not in seen:
                seen[key]=base; base+=1; P.extend([max(-32767,min(32767,round(c/S*32767))) for c in p]+[k]); N.extend([round(c*127) for c in r]+[0])
                for c in range(3): lo[c]=min(lo[c],p[c]); hi[c]=max(hi[c],p[c])
            I.append(seen[key])
    tot+=len(me.loop_triangles); d.to_mesh_clear()
assert base<65536
raw=struct.pack('<IIff',base,len(I),S,0)+P.tobytes()+N.tobytes()+I.tobytes(); g=gzip.compress(raw,9); open(a[1],'wb').write(g); print('ENGINE tris',tot,'verts',base,'kB',len(g)>>10,[round(v,2) for v in lo],[round(v,2) for v in hi])
