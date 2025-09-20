**A fully detailed, everything included**, **production-grade**, step by step, with **all YAMLs, files, folder structure, Dockerfiles, apps, ELK, Fluent Bit, ALB ingress, EBS CSI, ILM policies, index templates**, with **full explanations** and **all code included**.

---

# **0. Prerequisites / Infrastructure Requirements**

Before deploying:

1. **AWS Account**

   - IAM permissions for: EKS, EC2, ALB, EBS, IAM, CloudWatch

2. **AWS CLI**

   ```bash
   aws configure
   ```

3. **kubectl** configured for your EKS cluster:

   ```bash
   aws eks --region <region> update-kubeconfig --name <cluster-name>
   kubectl get nodes
   ```

4. **ALB Ingress Controller**

   ```bash
   eksctl utils associate-iam-oidc-provider \
       --cluster <cluster-name> --approve

   # Create IAM policy
   aws iam create-policy --policy-name ALBIngressControllerIAMPolicy \
       --policy-document file://iam-policy.json

   # Create ServiceAccount
   eksctl create iamserviceaccount \
       --cluster=<cluster-name> \
       --namespace=kube-system \
       --name=aws-load-balancer-controller \
       --attach-policy-arn=arn:aws:iam::<account-id>:policy/ALBIngressControllerIAMPolicy \
       --approve

   # Install controller
   kubectl apply -k github.com/aws/eks-charts/stable/aws-load-balancer-controller//crds?ref=master
   helm repo add eks https://aws.github.io/eks-charts
   helm repo update
   helm install aws-load-balancer-controller eks/aws-load-balancer-controller \
       -n kube-system \
       --set clusterName=<cluster-name> \
       --set serviceAccount.create=false \
       --set serviceAccount.name=aws-load-balancer-controller \
       --set region=<region>
   ```

5. **AWS EBS CSI Driver**

   ```bash
   helm repo add aws-ebs-csi-driver https://kubernetes-sigs.github.io/aws-ebs-csi-driver
   helm repo update
   helm install aws-ebs-csi-driver aws-ebs-csi-driver/aws-ebs-csi-driver \
       --namespace kube-system
   ```

6. **Docker installed** for building images. Push to ECR or DockerHub.

---

# ** Folder structure**

```
k8s-elk-project/
├─ node-app/
│   ├─ package.json
│   ├─ index.js
│   └─ Dockerfile
├─ flask-app/
│   ├─ requirements.txt
│   ├─ app.py
│   └─ Dockerfile
├─ k8s/
│   ├─ namespace.yaml
│   ├─ storageclass.yaml
│   ├─ node-app-deployment.yaml
│   ├─ flask-app-deployment.yaml
│   ├─ fluent-bit.yaml
│   ├─ elasticsearch.yaml
│   ├─ logstash.yaml
│   ├─ kibana.yaml
│   └─ alb-ingress.yaml
├─ elasticsearch/
│   ├─ ilm-policy.json
│   └─ index-template.json
└─ README.md
```

---

**Using IAM roles for Kubernetes service accounts for authentication in elasticsearch**

as per the elastic documentation

```

If you want to use Kubernetes service accounts for authentication, you need to add a symlink to the $AWS_WEB_IDENTITY_TOKEN_FILE environment variable (which should be automatically set by a Kubernetes pod) in the S3 repository config directory, so the repository can have the read access for the service account (a repository can’t read any files outside its config directory). For example:

mkdir -p "${ES_PATH_CONF}/repository-s3"
ln -s $AWS_WEB_IDENTITY_TOKEN_FILE "${ES_PATH_CONF}/repository-s3/aws-web-identity-token-file"
Important
The symlink must be created on all data and master eligible nodes and be readable by the elasticsearch user. By default, Elasticsearch runs as user elasticsearch using uid:gid 1000:0.

If the symlink exists, it will be used by default by all S3 repositories that don’t have explicit client credentials.

```

for this reason we are creating the symlink to the $AWS_WEB_IDENTITY_TOKEN_FILE environment variable. s3 repository cannot read anything outside it config directory.

# ** Elasticsearch ILM & Index Templates**

**elasticsearch/ilm-policy.json**

```json
{
  "policy": {
    "phases": {
      "hot": {
        "actions": {
          "rollover": { "max_age": "1d", "max_size": "50gb" }
        }
      },
      "delete": {
        "min_age": "30d",
        "actions": { "delete": {} }
      }
    }
  }
}
```

**elasticsearch/index-template.json**

```json
{
  "index_patterns": ["node-logs-*", "flask-logs-*"],
  "template": {
    "settings": {
      "number_of_shards": 3,
      "number_of_replicas": 1,
      "index.lifecycle.name": "app-logs-ilm",
      "index.lifecycle.rollover_alias": "app-logs"
    },
    "mappings": {
      "properties": {
        "message": { "type": "text" },
        "severity": { "type": "keyword" },
        "timestamp": { "type": "date" }
      }
    }
  }
}
```

---

# ** Deployment Commands**

```bash
# 1. Namespaces
kubectl apply -f k8s/namespace.yaml

# 2. StorageClass
kubectl apply -f k8s/storageclass.yaml

# 3. Build & push Docker images
sudo docker build -t thallavi/node-app-elk:latest ./node-app
sudo docker push thallavi/node-app-elk:latest
sudo docker build -t thallavi/flask-app-elk:latest ./flask-app
sudo docker push thallavi/flask-app-elk:latest

# 4. Deploy apps
kubectl apply -f k8s/node-app-deployment.yaml
kubectl apply -f k8s/flask-app-deployment.yaml

# 5. Deploy Fluent Bit
kubectl apply -f k8s/fluent-bit.yaml

# 6. Deploy ELK stack
kubectl apply -f k8s/elasticsearch.yaml
kubectl apply -f k8s/logstash.yaml
kubectl apply -f k8s/kibana.yaml

# 7. Deploy ALB ingress
kubectl apply -f k8s/alb-ingress.yaml


kubectl port-forward svc/elasticsearch -n elk 9200:9200

# 8. Configure ILM & Index template in Elasticsearch
curl -X PUT "http://localhost:9200/_ilm/policy/app-logs-ilm" \
  -H 'Content-Type: application/json' -d @elasticsearch/ilm-policy.json
curl -X PUT "http://localhost:9200/_index_template/app-logs-template" \
  -H 'Content-Type: application/json' -d @elasticsearch/index-template.json
```

**Scale the elastic search cluster :**
Once the first node is ready you can scale the cluster to whatever nodes you what using the scale command as below

```bash

kubectl scale statefulset elasticsearch -n elk --replicas=3

```

New pods (`elasticsearch-1 ` & `elasticsearch-2)` will automatically join the cluster via `
discovery.seed_hosts: elasticsearch-0.elasticsearch.elk.svc.cluster.local`

---

✅ **Result**

- Node.js + Flask apps running with **replicas**
- Logs collected by **Fluent Bit → Logstash → Elasticsearch**
- **Daily rolling indices**, 3 shards & 1 replica
- **ILM** policy: rollover daily, delete after 30 days
- **Kibana** dashboard ready for log visualization
- **ALB** ingress provides public DNS access `/node` and `/flask`
- **Persistent storage** via AWS EBS (CSI driver)
